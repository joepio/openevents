//! Modules in the server (docs/modules.md): every handeling a module decides on goes
//! through its `verwerk`; what happens goes to `reageer`; wekkers that are due go to
//! `wekker`. The module's answers are handelingen like any other: the profile's rules
//! still apply, and everything ends up in the log.

use std::sync::Arc;

use axum::extract::{Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use chrono::{DateTime, SecondsFormat, Utc};
use openevents_core::{Actor, QueryRequest, RegisterError, StoredEvent, SubmitOk};
use openevents_modules::{Manifest, ModuleError, ModuleHost};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::broadcast::error::RecvError;

use crate::{error_response, problem, writer, AppState};

/// Load the modules in `OPENEVENTS_MODULES` (a directory), with the JS runner from
/// `OPENEVENTS_JS_RUNNER` (default `<dir>/js-runner.wasm`).
pub fn from_env() -> Option<Arc<ModuleHost>> {
    let dir = std::env::var("OPENEVENTS_MODULES")
        .ok()
        .filter(|s| !s.is_empty())?;
    let runner = std::env::var("OPENEVENTS_JS_RUNNER")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("{dir}/js-runner.wasm"));
    let wasm = match std::fs::read(&runner) {
        Ok(w) => w,
        Err(e) => {
            tracing::error!("modules: no JS runner at {runner}: {e}");
            return None;
        }
    };
    let mut host = match ModuleHost::new(&wasm) {
        Ok(h) => h,
        Err(e) => {
            tracing::error!("modules: {e}");
            return None;
        }
    };
    match host.load_dir(std::path::Path::new(&dir)) {
        Ok(ids) => tracing::info!("modules loaded from {dir}: {}", ids.join(", ")),
        Err(e) => tracing::error!("modules: {e}"),
    }
    Some(Arc::new(host))
}

pub fn iso(t: DateTime<Utc>) -> String {
    t.to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn module_actor(m: &Manifest) -> Actor {
    Actor {
        id: m.actor.clone(),
        claims: m.claims.clone(),
        admin: false,
    }
}

async fn call(
    host: &Arc<ModuleHost>,
    module: &str,
    hook: &'static str,
    input: Value,
    nu: DateTime<Utc>,
) -> Result<Value, ModuleError> {
    let host = host.clone();
    let module = module.to_string();
    tokio::task::spawn_blocking(move || host.call(&module, hook, &input, nu))
        .await
        .map_err(|e| ModuleError::Failed {
            module: "?".into(),
            message: e.to_string(),
        })?
}

fn state_of(state: &AppState, subject: &str) -> Value {
    state
        .register
        .load_record(subject)
        .ok()
        .flatten()
        .map(|r| r.representation())
        .unwrap_or(Value::Null)
}

pub enum SubmitError {
    Register(RegisterError),
    Module(ModuleError),
}

impl SubmitError {
    pub fn into_response(self) -> Response {
        match self {
            SubmitError::Register(e) => error_response(e),
            SubmitError::Module(e) => {
                tracing::warn!("{e}");
                problem(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Module failed",
                    &e.to_string(),
                    None,
                )
            }
        }
    }
}

/// Submit an event; a handeling that a module decides on goes through its `verwerk`
/// first. The module gets the handeling, who does it, the current state of the subject
/// and the time; it answers with the commits (`{ "commits": [...] }`), a refusal
/// (`{ "weiger": "..." }`) or nothing (then the event goes in as it is).
pub async fn submit(
    state: &AppState,
    actor: &Actor,
    mut envelope: Value,
    nu: DateTime<Utc>,
) -> Result<SubmitOk, SubmitError> {
    if let Some(host) = &state.modules {
        let ty = envelope["type"].as_str().unwrap_or("").to_string();
        if let Some(m) = host.decider(&ty) {
            let subject = envelope["subject"].as_str().unwrap_or("").to_string();
            let input = json!({
                "handeling": envelope,
                "actor": { "id": actor.id, "claims": actor.claims },
                "stand": state_of(state, &subject),
                "nu": iso(nu),
            });
            let out = call(host, &m.id, "verwerk", input, nu)
                .await
                .map_err(SubmitError::Module)?;
            if let Some(reden) = out["weiger"].as_str() {
                return Err(SubmitError::Register(RegisterError::Invalid(
                    reden.to_string(),
                    vec![openevents_core::InvalidParam {
                        name: "/data".into(),
                        code: "geweigerd".into(),
                        reason: reden.into(),
                    }],
                )));
            }
            if out["commits"].is_array() {
                envelope["data"] = json!({ "commits": out["commits"] });
            }
        }
    }
    state
        .register
        .submit(actor, envelope)
        .await
        .map_err(SubmitError::Register)
}

/// The handelingen a module returns (`{ "handelingen": [ { type, subject, data } ] }`),
/// submitted as the module. Ids derive from what caused them, so a second run of the
/// same reaction is recognised and not stored twice.
async fn act(state: &AppState, m: &Manifest, out: &Value, cause: &str, nu: DateTime<Utc>) {
    let me = module_actor(m);
    for (i, h) in out["handelingen"]
        .as_array()
        .into_iter()
        .flatten()
        .enumerate()
    {
        let envelope = json!({
            "specversion": "1.0",
            "id": format!("{}:{cause}:{i}", m.id),
            "source": m.source(),
            "type": h["type"],
            "subject": h["subject"],
            "data": h.get("data").cloned().unwrap_or(json!({})),
        });
        if let Err(e) = submit(state, &me, envelope, nu).await {
            let r = e.into_response();
            let status = r.status();
            let body = axum::body::to_bytes(r.into_body(), 16 * 1024)
                .await
                .unwrap_or_default();
            tracing::warn!(
                "module {}: handeling {} refused ({status}): {}",
                m.id,
                h["type"],
                String::from_utf8_lossy(&body)
            );
        }
    }
}

/// How deep a chain of reactions may go: a module may react to what it did itself (the
/// dwangsom after a beslissing), but not forever.
const MAX_DEPTH: usize = 3;

/// One handeling as the module sent it: the events of one transaction (one per commit,
/// each with its own subject) put back together, with the handeling's own id and subject
/// and all commits in `data.commits`.
fn handeling_of(group: &[Arc<StoredEvent>]) -> Value {
    let first = &group[0].event;
    if group.len() == 1 && first.get("transactionid").is_none() {
        let mut ev = first.clone();
        ev["data"] = json!({ "commits": [first["data"].clone()] });
        return ev;
    }
    let mut ev = first.clone();
    if let Some(o) = ev.as_object_mut() {
        o.remove("sequence");
        o.remove("sequencetype");
    }
    ev["id"] = first["transactionid"].clone();
    if let Some(s) = first["transactionsubject"].as_str() {
        ev["subject"] = json!(s);
    }
    ev["data"] =
        json!({ "commits": group.iter().map(|s| s.event["data"].clone()).collect::<Vec<_>>() });
    ev
}

/// Follow the register and give each handeling to the modules that react to it, once,
/// with all its commits. A module's own handelingen count too, up to [`MAX_DEPTH`].
pub async fn run_reactions(state: AppState) {
    let Some(host) = state.modules.clone() else {
        return;
    };
    let mut rx = state.register.subscribe();
    let mut next: Option<Arc<StoredEvent>> = None;
    loop {
        let first = match next.take() {
            Some(e) => e,
            None => match rx.recv().await {
                Ok(s) => s,
                Err(RecvError::Lagged(n)) => {
                    tracing::warn!("modules: {n} events missed (too busy)");
                    continue;
                }
                Err(RecvError::Closed) => return,
            },
        };
        // The events of one transaction are sent together, so the rest is already here.
        let mut group = vec![first.clone()];
        if let Some(tx) = first.event["transactionid"].as_str() {
            loop {
                match rx.try_recv() {
                    Ok(e) if e.event["transactionid"].as_str() == Some(tx) => group.push(e),
                    Ok(e) => {
                        next = Some(e);
                        break;
                    }
                    Err(_) => break,
                }
            }
        }
        let ev = handeling_of(&group);
        let ty = ev["type"].as_str().unwrap_or("");
        for m in host.manifests().filter(|m| m.reacts_to(ty)) {
            let id = ev["id"].as_str().unwrap_or("?");
            let own = format!("{}:", m.id);
            let depth = id.split_inclusive(':').take_while(|p| *p == own).count();
            if depth >= MAX_DEPTH {
                tracing::warn!("module {}: reactions go too deep at {id}", m.id);
                continue;
            }
            let nu = ev["time"]
                .as_str()
                .and_then(|t| DateTime::parse_from_rfc3339(t).ok())
                .map(|t| t.with_timezone(&Utc))
                .unwrap_or_else(Utc::now);
            let subject = ev["subject"].as_str().unwrap_or(&first.subject);
            let input = json!({ "event": ev, "stand": state_of(&state, subject), "nu": iso(nu) });
            match call(&host, &m.id, "reageer", input, nu).await {
                Ok(out) => act(&state, m, &out, id, nu).await,
                Err(e) => tracing::warn!("{e}"),
            }
        }
    }
}

/// Let the wekkers go off that are due at `nu`: give each to its module's `wekker`, do
/// what it returns, and mark the wekker afgegaan. Returns the wekkers that went off.
pub async fn fire_wekkers(state: &AppState, nu: DateTime<Utc>) -> Vec<String> {
    let Some(host) = state.modules.clone() else {
        return vec![];
    };
    let mut fired = Vec::new();
    for m in host.manifests() {
        let (Some(ty), Some(afgegaan)) = (&m.wekker_type, &m.wekker_afgegaan) else {
            continue;
        };
        let me = module_actor(m);
        let filter = json!({ "op": "and", "args": [
            { "op": "=", "args": [ { "property": "status" }, "gepland" ] },
            { "op": "<=", "args": [ { "property": "op" }, iso(nu) ] },
        ] });
        let due = match state.register.query(
            &me,
            &QueryRequest {
                type_name: ty.clone(),
                mine: false,
                about: None,
                filter: Some(filter),
                fields: None,
                page_size: Some(100),
                cursor: None,
                include: None,
                sort: Some(vec![openevents_core::SortKey {
                    field: "op".into(),
                    order: None,
                }]),
            },
        ) {
            Ok(v) => v["results"].as_array().cloned().unwrap_or_default(),
            Err(e) => {
                tracing::warn!("module {}: wekkers: {e}", m.id);
                continue;
            }
        };
        for w in due {
            let subject = w["_meta"]["subject"].as_str().unwrap_or("").to_string();
            let zaak = w["zaak"].as_str().unwrap_or("").to_string();
            let input = json!({ "wekker": w, "stand": state_of(state, &zaak), "nu": iso(nu) });
            match call(&host, &m.id, "wekker", input, nu).await {
                Ok(out) => {
                    act(state, m, &out, &subject, nu).await;
                    let envelope = json!({
                        "specversion": "1.0",
                        "id": format!("{}:{subject}:afgegaan", m.id),
                        "source": m.source(),
                        "type": afgegaan,
                        "subject": subject,
                        "data": { "commits": [ { "resourceId": subject, "type": ty,
                            "patch": { "status": "afgegaan", "afgegaanOp": iso(nu) } } ] },
                    });
                    match submit(state, &me, envelope, nu).await {
                        Ok(_) => fired.push(subject),
                        Err(e) => tracing::warn!(
                            "module {}: marking {subject}: {}",
                            m.id,
                            e.into_response().status()
                        ),
                    }
                }
                Err(e) => tracing::warn!("{e}"),
            }
        }
    }
    fired
}

/// Every `OPENEVENTS_WEKKER_SECONDS` (default 30): the wekkers that are due.
pub async fn run_wekkers(state: AppState) {
    if state.modules.is_none() {
        return;
    }
    let secs: u64 = std::env::var("OPENEVENTS_WEKKER_SECONDS")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(30);
    let mut tick = tokio::time::interval(std::time::Duration::from_secs(secs.max(1)));
    loop {
        tick.tick().await;
        let fired = fire_wekkers(&state, Utc::now()).await;
        if !fired.is_empty() {
            tracing::info!("wekkers afgegaan: {}", fired.join(", "));
        }
    }
}

// ---------- endpoints ----------

/// `GET /modules`: which modules are loaded and what they do.
pub async fn list(State(state): State<AppState>) -> Json<Value> {
    let list: Vec<Value> = state
        .modules
        .iter()
        .flat_map(|h| h.manifests())
        .map(|m| m.raw.clone())
        .collect();
    Json(json!({ "modules": list }))
}

#[derive(Deserialize)]
pub struct Klok {
    nu: Option<String>,
}

/// `POST /modules/wekkers?nu=<moment>` (admin): let go off what is due at that moment.
/// For demos and tests: "zes weken later".
pub async fn wekkers(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(k): Query<Klok>,
) -> Response {
    let a = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    if !a.admin {
        return error_response(RegisterError::Forbidden);
    }
    let nu = match k.nu.as_deref().map(DateTime::parse_from_rfc3339) {
        None => Utc::now(),
        Some(Ok(t)) => t.with_timezone(&Utc),
        Some(Err(e)) => {
            return problem(
                StatusCode::BAD_REQUEST,
                "Bad request",
                &format!("nu: {e}"),
                None,
            )
        }
    };
    let fired = fire_wekkers(&state, nu).await;
    Json(json!({ "nu": iso(nu), "afgegaan": fired })).into_response()
}
