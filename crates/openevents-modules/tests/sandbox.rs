//! The sandbox: logic runs, the clock is the host's, endless loops stop, nothing leaks.

use chrono::{TimeZone, Utc};
use openevents_modules::{ModuleError, ModuleHost};
use serde_json::json;

fn host(js: &str) -> ModuleHost {
    let wasm = std::fs::read(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../modules/js-runner.wasm"
    ))
    .expect("build modules/js-runner first: modules/js-runner/build.sh");
    let mut h = ModuleHost::new(&wasm).unwrap();
    h.add(json!({ "id": "t", "verwerkt": ["x.gedaan"] }), js.into())
        .unwrap();
    h
}

#[test]
fn logic_and_the_hosts_clock() {
    let h = host(
        "function verwerk(i) {
           const t = new Date(Date.now() + i.weken * 7 * 86400000);
           return { termijn: t.toISOString(), wie: i.wie.toUpperCase() };
         }",
    );
    let nu = Utc.with_ymd_and_hms(2026, 12, 7, 10, 0, 0).unwrap();
    let out = h
        .call("t", "verwerk", &json!({ "weken": 6, "wie": "jan" }), nu)
        .unwrap();
    assert_eq!(
        out,
        json!({ "termijn": "2027-01-18T10:00:00.000Z", "wie": "JAN" })
    );
    // No such hook: no answer.
    assert_eq!(h.call("t", "reageer", &json!({}), nu).unwrap(), json!(null));
    assert_eq!(h.decider("x.gedaan").unwrap().id, "t");
}

#[test]
fn an_endless_loop_stops() {
    let mut h = host("function verwerk() { while (true) {} }");
    h.limits.fuel = 50_000_000;
    let e = h.call("t", "verwerk", &json!({}), Utc::now()).unwrap_err();
    assert!(matches!(e, ModuleError::Failed { .. }), "{e}");
    assert!(e.to_string().contains("fuel"), "{e}");
}

#[test]
fn exceptions_are_errors_and_no_outside_world() {
    let h = host("function verwerk(i) { if (!i.ok) throw new Error('gronden ontbreken'); return typeof require + typeof fetch + typeof process; }");
    let e = h
        .call("t", "verwerk", &json!({ "ok": false }), Utc::now())
        .unwrap_err();
    assert!(e.to_string().contains("gronden ontbreken"), "{e}");
    assert_eq!(
        h.call("t", "verwerk", &json!({ "ok": true }), Utc::now())
            .unwrap(),
        json!("undefinedundefinedundefined")
    );
}
