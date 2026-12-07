//! Runs one hook of an OpenEvents module written in JavaScript.
//!
//! A WASI program, run by the modulehost in wasmtime with a fuel limit, a memory limit,
//! no files, no network and a clock that the host sets. Reads one JSON object on stdin:
//!
//! ```json
//! { "source": "function beslis(input) { ... }", "hook": "beslis", "input": { ... } }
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
    out.to_json(&mut ctx).map_err(|e| e.to_string())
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
