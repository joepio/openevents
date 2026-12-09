//! Runs one hook of an OpenEvents module written in JavaScript.
//!
//! A WASI program, run by the modulehost in wasmtime with a fuel limit, a memory limit,
//! no files, no network and a clock that the host sets. Reads one JSON object on stdin:
//!
//! ```json
//! { "source": "function verwerk(input) { ... }", "hook": "verwerk", "input": { ... } }
//! ```
//!
//! evaluates the source as a script, calls the global function named `hook` with
//! `input`, and writes its return value as JSON on stdout. An exception is written as
//! `{ "fout": "<message>" }`.
//!
//! One way out of the sandbox: the global `__openevents(json)`, a call to the host
//! (imports `openevents.call` and `openevents.result`). The host decides what it
//! answers: the state of a subject, a query with the module's rights. The prelude
//! (`vraag`, `query`, `stand`) wraps it.

use std::io::{Read, Write};

use boa_engine::{js_string, Context, JsNativeError, JsResult, JsValue, NativeFunction, Source};

#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "openevents")]
extern "C" {
    /// Hand the host a request (JSON); returns the length of its answer, or -1.
    fn call(ptr: *const u8, len: u32) -> i32;
    /// Copy the host's last answer to `ptr`.
    fn result(ptr: *mut u8);
}

#[cfg(target_arch = "wasm32")]
fn host_call(req: &str) -> Option<String> {
    let n = unsafe { call(req.as_ptr(), req.len() as u32) };
    if n < 0 {
        return None;
    }
    let mut buf = vec![0u8; n as usize];
    unsafe { result(buf.as_mut_ptr()) };
    String::from_utf8(buf).ok()
}

#[cfg(not(target_arch = "wasm32"))]
fn host_call(_req: &str) -> Option<String> {
    None
}

fn openevents(_this: &JsValue, args: &[JsValue], ctx: &mut Context) -> JsResult<JsValue> {
    let req = args
        .first()
        .and_then(|a| a.as_string())
        .map(|s| s.to_std_string_escaped())
        .ok_or_else(|| JsNativeError::typ().with_message("__openevents(json string)"))?;
    let answer = host_call(&req).unwrap_or_else(|| r#"{"fout":"de host antwoordt niet"}"#.into());
    let _ = ctx;
    Ok(JsValue::from(js_string!(answer)))
}

fn run(req: &serde_json::Value) -> Result<serde_json::Value, String> {
    let source = req["source"].as_str().ok_or("source ontbreekt")?;
    let hook = req["hook"].as_str().ok_or("hook ontbreekt")?;
    let mut ctx = Context::default();
    ctx.register_global_callable(js_string!("__openevents"), 1, NativeFunction::from_fn_ptr(openevents))
        .map_err(|e| e.to_string())?;
    ctx.eval(Source::from_bytes(source))
        .map_err(|e| format!("module laden: {e}"))?;
    let f = ctx
        .global_object()
        .get(js_string!(hook), &mut ctx)
        .map_err(|e| e.to_string())?;
    let Some(f) = f.as_callable() else {
        // A module need not have every hook: no function is no answer.
        return Ok(serde_json::Value::Null);
    };
    let input = JsValue::from_json(&req["input"], &mut ctx).map_err(|e| e.to_string())?;
    let out = f
        .call(&JsValue::undefined(), &[input], &mut ctx)
        .map_err(|e| e.to_string())?;
    if out.is_undefined() {
        return Ok(serde_json::Value::Null);
    }
    // Through JSON.stringify, as a module author expects: a field that is undefined
    // is left out (boa's own to_json panics on it).
    let json = ctx
        .global_object()
        .get(js_string!("JSON"), &mut ctx)
        .map_err(|e| e.to_string())?;
    let stringify = json
        .as_object()
        .ok_or("JSON ontbreekt")?
        .get(js_string!("stringify"), &mut ctx)
        .map_err(|e| e.to_string())?;
    let text = stringify
        .as_callable()
        .ok_or("JSON.stringify ontbreekt")?
        .call(&json, &[out], &mut ctx)
        .map_err(|e| e.to_string())?;
    let text = text
        .as_string()
        .ok_or("uitkomst is geen JSON")?
        .to_std_string_escaped();
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

fn main() {
    let mut buf = String::new();
    let out = match std::io::stdin().read_to_string(&mut buf) {
        Err(e) => serde_json::json!({ "fout": e.to_string() }),
        Ok(_) => match serde_json::from_str::<serde_json::Value>(&buf) {
            Err(e) => serde_json::json!({ "fout": format!("invoer: {e}") }),
            Ok(req) => match run(&req) {
                Ok(v) => serde_json::json!({ "uitkomst": v }),
                Err(e) => serde_json::json!({ "fout": e }),
            },
        },
    };
    let _ = std::io::stdout().write_all(out.to_string().as_bytes());
}
