//! Scenario's per module, als bestanden: `examples/modules/<module>/tests/*.json`.
//!
//! Een scenario is een lijst stappen: wie doet welke handeling wanneer, en wat er dan
//! moet gelden. Zo is elke regel van een domein een leesbaar voorbeeld, en kan een
//! tweede implementatie (in een andere taal) tegen dezelfde bestanden draaien.
//!
//! ```json
//! { "naam": "...",
//!   "personen": { "jan": { "rol": "inwoner" }, "bram": { "rol": "medewerker", "team": "bezwaar" } },
//!   "stappen": [
//!     { "nu": "2027-01-04T09:00:00Z" },
//!     { "gegeven": [ { "id": "urn:brp:jan", "type": "nl.vng.basisregistraties.persoon", "naam": "Jan", ... } ] },
//!     { "door": "jan", "doe": "nl.vng.bezwaar.bezwaar.ingediend", "subject": "urn:b:1",
//!       "data": { ... }, "verwacht": "ok" | "geweigerd" | "verboden" | "ongeldig", "reden": "deel van de reden" },
//!     { "wekkers": "2027-03-01T00:00:00Z" },
//!     { "stand": "urn:b:1", "door": "bram", "bevat": { "status": "besloten" } },
//!     { "stand": "urn:b:1", "door": "karel", "verwacht": "onzichtbaar" },
//!     { "query": { "type": "openevents.taak", "filter": "zaak = 'urn:b:1'" }, "door": "bram", "aantal": 1, "bevat": [ { ... } ] },
//!     { "vraag": "openbareruimte/ontvanger", "door": "jan", "data": { ... }, "bevat": { ... } },
//!     { "handelingen": "urn:b:1", "door": "jan", "wel": [ "...gronden-aangevuld" ], "niet": [ "...besloten" ] },
//!     { "start": "nl.vng.bezwaar", "door": "jan", "wel": [ "...ingediend" ] }
//!   ] }
//! ```
//!
//! Een persoon `x` heeft id `https://id.example.nl/x` en de claims die erbij staan.
//! `door: "admin"` is de beheerder. Reacties van modules lopen op de achtergrond; na
//! elke stap wacht de runner tot het register stil is.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use chrono::{DateTime, Utc};
use openevents_core::kv::MemoryStore;
use openevents_core::{Actor, QueryRequest, Register};
use openevents_modules::ModuleHost;
use openevents_server::auth::{AuthConfig, Tickets};
use openevents_server::{modules, AppState};
use serde_json::{json, Value};

fn root(p: &str) -> PathBuf {
    PathBuf::from(format!("{}/../../{p}", env!("CARGO_MANIFEST_DIR")))
}

async fn state() -> AppState {
    let wasm = std::fs::read(root("modules/js-runner.wasm"))
        .expect("build modules/js-runner first: modules/js-runner/build.sh");
    let mut host = ModuleHost::new(&wasm).unwrap();
    host.load_dir(&root("examples/modules")).unwrap();
    let state = AppState {
        register: Arc::new(Register::open(Arc::new(MemoryStore::new())).unwrap()),
        auth: AuthConfig {
            dev_auth: true,
            admins: vec!["urn:admin".into()],
            ..Default::default()
        },
        tickets: Arc::new(Tickets::default()),
        schemas: Arc::new(openevents_server::schemas::Schemas::new(Some(root(
            "examples/schemas",
        )))),
        notificaties: vec![],
        klantinteracties: None,
        brp: None,
        dso: None,
        modules: Some(Arc::new(host)),
    };
    modules::install(&state).await;
    tokio::spawn(modules::run_reactions(state.clone()));
    state
}

/// Wait until nothing has been written for a while: the modules' reactions are done.
/// The pause must be longer than one reaction takes, also on a busy CI machine where all
/// scenarios run at once; 120 ms was not, and made this test fail now and then.
async fn settle(state: &AppState) {
    let mut last = state.register.head().unwrap();
    loop {
        tokio::time::sleep(Duration::from_millis(750)).await;
        let now = state.register.head().unwrap();
        if now == last {
            return;
        }
        last = now;
    }
}

/// Does `have` contain everything in `want`? Objects partially, arrays element-wise
/// (each wanted element somewhere in the array), other values equal.
fn contains(have: &Value, want: &Value) -> bool {
    match (have, want) {
        (Value::Object(h), Value::Object(w)) => w
            .iter()
            .all(|(k, v)| contains(h.get(k).unwrap_or(&Value::Null), v)),
        (Value::Array(h), Value::Array(w)) => w.iter().all(|x| h.iter().any(|y| contains(y, x))),
        (Value::String(h), Value::String(w)) if w.starts_with('~') => h.contains(&w[1..]),
        _ => have == want,
    }
}

struct Run {
    state: AppState,
    personen: serde_json::Map<String, Value>,
    nu: DateTime<Utc>,
    n: usize,
}

impl Run {
    fn actor(&self, naam: &str) -> Actor {
        if naam == "admin" {
            return Actor {
                id: "urn:admin".into(),
                claims: json!({}),
                admin: true,
            };
        }
        let claims = self
            .personen
            .get(naam)
            .cloned()
            .unwrap_or_else(|| panic!("onbekende persoon {naam}"));
        Actor {
            id: claims["id"]
                .as_str()
                .map(String::from)
                .unwrap_or_else(|| format!("https://id.example.nl/{naam}")),
            claims,
            admin: false,
        }
    }

    async fn step(&mut self, s: &Value) -> Result<(), String> {
        if let Some(t) = s["nu"].as_str() {
            self.nu = DateTime::parse_from_rfc3339(t)
                .map_err(|e| format!("nu: {e}"))?
                .with_timezone(&Utc);
        }
        let door = s["door"].as_str().unwrap_or("admin");
        // Gegeven: resources die er al zijn (basisregistraties, eerdere besluiten),
        // als één transactie, op gezag van hun profielen.
        if let Some(list) = s["gegeven"].as_array() {
            self.n += 1;
            let mut commits = Vec::new();
            let mut trust = Vec::new();
            for r in list {
                let mut data = r.clone();
                let o = data.as_object_mut().ok_or("gegeven: objecten")?;
                let id = o.remove("id").ok_or("gegeven: id ontbreekt")?;
                let ty = o.remove("type").ok_or("gegeven: type ontbreekt")?;
                if let Some(p) = self
                    .state
                    .register
                    .profile_of_type(ty.as_str().unwrap_or(""))
                {
                    trust.push(p);
                }
                commits.push(json!({ "resourceId": id, "type": ty, "resourceData": data }));
            }
            let ev = json!({
                "specversion": "1.0", "id": format!("gegeven-{}", self.n), "source": "urn:scenario",
                "type": "json.commit.transaction", "subject": "urn:scenario:gegeven",
                "time": modules::iso(self.nu), "data": { "commits": commits },
            });
            self.state
                .register
                .submit_with(&self.actor("admin"), ev, &trust)
                .await
                .map_err(|e| format!("gegeven: {e:?}"))?;
            settle(&self.state).await;
        }
        if let Some(ty) = s["doe"].as_str() {
            self.n += 1;
            let a = self.actor(door);
            let ev = json!({
                "specversion": "1.0", "id": format!("stap-{}", self.n), "source": "urn:scenario",
                "type": ty, "subject": s["subject"], "time": modules::iso(self.nu),
                "data": s.get("data").cloned().unwrap_or(json!({})),
            });
            let got = match modules::submit(&self.state, &a, ev, self.nu).await {
                Ok(_) => ("ok".to_string(), String::new()),
                Err(e) => {
                    let r = e.into_response();
                    let status = r.status().as_u16();
                    let body = axum::body::to_bytes(r.into_body(), 64 * 1024)
                        .await
                        .unwrap();
                    let body: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
                    let code = body["invalidParams"][0]["code"].as_str().unwrap_or("");
                    let kind = match (status, code) {
                        (422, "geweigerd") => "geweigerd",
                        (403, _) => "verboden",
                        (400 | 422, _) => "ongeldig",
                        (409 | 412, _) => "conflict",
                        _ => "fout",
                    };
                    (kind.to_string(), body.to_string())
                }
            };
            let want = s["verwacht"].as_str().unwrap_or("ok");
            if got.0 != want {
                return Err(format!(
                    "{ty} door {door}: verwacht {want}, kreeg {} {}",
                    got.0, got.1
                ));
            }
            if let Some(r) = s["reden"].as_str() {
                if !got.1.contains(r) {
                    return Err(format!("{ty}: reden bevat niet '{r}': {}", got.1));
                }
            }
            // The first reactions also load their modules, all scenarios at once: that can
            // take longer than the pause in `settle`.
            if self.n <= 3 {
                tokio::time::sleep(Duration::from_secs(2)).await;
            }
            settle(&self.state).await;
        }
        if let Some(t) = s["wekkers"].as_str() {
            let at = DateTime::parse_from_rfc3339(t)
                .map_err(|e| format!("wekkers: {e}"))?
                .with_timezone(&Utc);
            self.nu = at;
            // Repeat: a wekker can set a new one that is also due.
            for _ in 0..5 {
                let fired = modules::fire_wekkers(&self.state, at).await;
                settle(&self.state).await;
                if fired.is_empty() {
                    break;
                }
            }
        }
        if let Some(subject) = s["stand"].as_str() {
            let a = self.actor(door);
            let got = self.state.register.get_subject(&a, subject);
            match (s["verwacht"].as_str(), got) {
                (Some("onzichtbaar"), Ok(v)) => {
                    return Err(format!("{subject} is zichtbaar voor {door}: {v}"))
                }
                (Some("onzichtbaar"), Err(_)) => {}
                (_, Err(e)) => return Err(format!("{subject} voor {door}: {e}")),
                (_, Ok(v)) => {
                    let state = &v;
                    if let Some(want) = s.get("bevat") {
                        if !contains(state, want) {
                            return Err(format!("{subject}: verwacht {want}, stand {state}"));
                        }
                    }
                    for f in s["zonder"].as_array().into_iter().flatten() {
                        let f = f.as_str().unwrap_or("");
                        if !state[f].is_null() {
                            return Err(format!(
                                "{subject}: {f} hoort er voor {door} niet te zijn: {state}"
                            ));
                        }
                    }
                }
            }
        }
        if let Some(q) = s.get("query") {
            let a = self.actor(door);
            let q: QueryRequest =
                serde_json::from_value(q.clone()).map_err(|e| format!("query: {e}"))?;
            let res = self
                .state
                .register
                .query(&a, &q)
                .map_err(|e| format!("query: {e:?}"))?;
            let results = res["results"].as_array().cloned().unwrap_or_default();
            if let Some(n) = s["aantal"].as_u64() {
                if results.len() as u64 != n {
                    return Err(format!(
                        "query {}: verwacht {n} resultaten, kreeg {}: {}",
                        q.type_name,
                        results.len(),
                        Value::Array(results.clone())
                    ));
                }
            }
            if let Some(want) = s.get("bevat") {
                if !contains(&Value::Array(results.clone()), want) {
                    return Err(format!(
                        "query {}: verwacht {want} in {}",
                        q.type_name,
                        Value::Array(results)
                    ));
                }
            }
        }
        if let Some(v) = s["vraag"].as_str() {
            let a = self.actor(door);
            let (module, naam) = v.split_once('/').ok_or("vraag: module/vraag")?;
            let data = s.get("data").cloned().unwrap_or(Value::Null);
            let antwoord = modules::vraag_aan(&self.state, &a, module, naam, data, self.nu)
                .await
                .map_err(|r| format!("vraag {v}: {}", r.status()))?;
            if let Some(want) = s.get("bevat") {
                if !contains(&antwoord, want) {
                    return Err(format!("vraag {v}: verwacht {want} in {antwoord}"));
                }
            }
        }
        let wat = match (s["handelingen"].as_str(), s["start"].as_str()) {
            (Some(subject), _) => Some((Some(subject), None)),
            (None, Some(p)) => Some((None, Some(p))),
            _ => None,
        };
        if let Some((subject, profile)) = wat {
            let a = self.actor(door);
            // Wie het onderwerp niet mag zien, kan er ook niets mee.
            let list = match modules::mogelijke(&self.state, &a, subject, profile, self.nu).await {
                Ok(l) => l,
                Err(r) if r.status() == 404 => vec![],
                Err(r) => return Err(format!("handelingen: {}", r.status())),
            };
            let types: Vec<&str> = list.iter().filter_map(|h| h["type"].as_str()).collect();
            for w in s["wel"].as_array().into_iter().flatten() {
                let w = w.as_str().unwrap_or("");
                if !types.iter().any(|t| t.ends_with(w)) {
                    return Err(format!("{door} zou {w} moeten kunnen; wel: {types:?}"));
                }
            }
            for w in s["niet"].as_array().into_iter().flatten() {
                let w = w.as_str().unwrap_or("");
                if types.iter().any(|t| t.ends_with(w)) {
                    return Err(format!("{door} zou {w} niet moeten kunnen; wel: {types:?}"));
                }
            }
        }
        Ok(())
    }
}

fn scenario_files() -> Vec<PathBuf> {
    let mut out = Vec::new();
    for m in std::fs::read_dir(root("examples/modules"))
        .unwrap()
        .flatten()
    {
        let dir = m.path().join("tests");
        if let Ok(rd) = std::fs::read_dir(&dir) {
            for f in rd.flatten() {
                if f.path().extension().and_then(|e| e.to_str()) == Some("json") {
                    out.push(f.path());
                }
            }
        }
    }
    out.sort();
    out
}

async fn run_file(path: &Path) -> Result<usize, String> {
    let sc: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap())
        .map_err(|e| format!("geen JSON: {e}"))?;
    let mut run = Run {
        state: state().await,
        personen: sc["personen"].as_object().cloned().unwrap_or_default(),
        nu: Utc::now(),
        n: 0,
    };
    let stappen = sc["stappen"].as_array().cloned().unwrap_or_default();
    for (i, s) in stappen.iter().enumerate() {
        run.step(s)
            .await
            .map_err(|e| format!("stap {}: {e}", i + 1))?;
    }
    Ok(stappen.len())
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn module_scenarios() {
    let _ = tracing_subscriber::fmt().with_test_writer().try_init();
    let filter = std::env::var("SCENARIO").unwrap_or_default();
    // Elk scenario heeft zijn eigen register; ze lopen tegelijk.
    let mut runs = Vec::new();
    for f in scenario_files() {
        let name = f
            .strip_prefix(root("examples/modules"))
            .unwrap_or(&f)
            .display()
            .to_string();
        if !name.contains(&filter) {
            continue;
        }
        runs.push((name, tokio::spawn(async move { run_file(&f).await })));
    }
    let n = runs.len();
    let mut failed = Vec::new();
    for (name, run) in runs {
        match run.await.unwrap_or_else(|e| Err(format!("paniek: {e}"))) {
            Ok(k) => eprintln!("ok    {name} ({k} stappen)"),
            Err(e) => {
                eprintln!("FOUT  {name}: {e}");
                failed.push(format!("{name}: {e}"));
            }
        }
    }
    assert!(n > 0, "geen scenario's gevonden");
    assert!(
        failed.is_empty(),
        "{} van {n} scenario's faalden:\n{}",
        failed.len(),
        failed.join("\n")
    );
}
