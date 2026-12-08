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

use std::io::{Read, Write};

use boa_engine::{js_string, Context, JsValue, Source};

fn run(req: &serde_json::Value) -> Result<serde_json::Value, String> {
    let source = req["source"].as_str().ok_or("source ontbreekt")?;
    let hook = req["hook"].as_str().ok_or("hook ontbreekt")?;
    let mut ctx = Context::default();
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
