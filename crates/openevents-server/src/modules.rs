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
use openevents_modules::Services;
use openevents_modules::{Manifest, ModuleError, ModuleHost};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::broadcast::error::RecvError;

use crate::{actor as reader, error_response, problem, writer, AppState};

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

/// Register the basis profile (wekkers, berichten, taken) and the profiles that modules
/// bring along (`profiel.json`). Call once at start, after the other profiles.
pub async fn install(state: &AppState) {
    let Some(host) = &state.modules else {
        return;
    };
    let system = Actor {
        id: "urn:openevents:system".into(),
        claims: json!({}),
        admin: true,
    };
    let basis: Value =
        serde_json::from_str(openevents_modules::BASIS_PROFILE_JSON).expect("basis.json");
    let mut profiles = vec![basis];
    profiles.extend(host.loaded().filter_map(|m| m.profile.clone()));
    for raw in profiles {
        let id = raw["id"].as_str().unwrap_or_default().to_string();
        let raw = match state.schemas.resolve_profile(raw).await {
            Ok(r) => r,
            Err(e) => {
                tracing::error!("module profile {id}: {e}");
                continue;
            }
        };
        match state.register.put_profile(&system, &id, raw) {
            Ok(_) => tracing::info!("module profile {id} installed"),
            Err(e) => tracing::error!("module profile {id} is invalid: {e:?}"),
        }
    }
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

/// What a module may ask while it runs: `stand` of a subject and `query`, both with the
/// module's own rights (its actor, usually `rol=systeem`).
fn services(state: &AppState, m: &Manifest) -> Services {
    let register = state.register.clone();
    let me = module_actor(m);
    Arc::new(move |req: &Value| match req["op"].as_str() {
        Some("stand") => {
            let subject = req["subject"].as_str().unwrap_or("");
            let stand = match register.may_read_subject(subject, &me) {
                Ok(true) => register
                    .load_record(subject)
                    .ok()
                    .flatten()
                    .filter(|r| !r.deleted)
                    .map(|r| r.representation())
                    .unwrap_or(Value::Null),
                _ => Value::Null,
            };
            json!({ "stand": stand })
        }
        Some("query") => {
            let mut q = req.clone();
            if let Some(o) = q.as_object_mut() {
                o.remove("op");
            }
            match serde_json::from_value::<QueryRequest>(q) {
                Err(e) => json!({ "fout": format!("query: {e}") }),
                Ok(q) => match register.query(&me, &q) {
                    Ok(v) => json!({ "results": v["results"] }),
                    Err(e) => json!({ "fout": format!("query: {e}") }),
                },
            }
        }
        other => json!({ "fout": format!("onbekende vraag {other:?}") }),
    })
}

async fn call(
    state: &AppState,
    host: &Arc<ModuleHost>,
    module: &str,
    hook: &'static str,
    input: Value,
    nu: DateTime<Utc>,
) -> Result<Value, ModuleError> {
    let host = host.clone();
    let svc = host.get(module).map(|m| services(state, m));
    let module = module.to_string();
    tokio::task::spawn_blocking(move || host.call_with(&module, hook, &input, nu, svc))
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
    envelope: Value,
    nu: DateTime<Utc>,
) -> Result<SubmitOk, SubmitError> {
    submit_by(state, actor, envelope, nu, None).await
}

/// [`submit`], by a module (`by`) or by someone else. The handeling's own rule and
/// input schema are checked before its module sees it (unless the module itself does
/// it); the commits the module returns are written on the module's authority. What a
/// module submits itself is trusted for its own profiles.
pub async fn submit_by(
    state: &AppState,
    actor: &Actor,
    mut envelope: Value,
    nu: DateTime<Utc>,
    by: Option<&Manifest>,
) -> Result<SubmitOk, SubmitError> {
    let mut trust: Vec<String> = by.map(|m| m.profiles()).unwrap_or_default();
    if by.is_none() {
        state
            .register
            .check_bijlagen(actor, &envelope)
            .map_err(SubmitError::Register)?;
    }
    if let Some(host) = &state.modules {
        let ty = envelope["type"].as_str().unwrap_or("").to_string();
        if let Some(m) = host.decider(&ty) {
            if by.map(|b| b.id.as_str()) != Some(m.id.as_str()) {
                state
                    .register
                    .check_handeling(actor, &envelope)
                    .map_err(SubmitError::Register)?;
            }
            trust = m.profiles();
            let subject = envelope["subject"].as_str().unwrap_or("").to_string();
            let input = json!({
                "handeling": envelope,
                "actor": { "id": actor.id, "claims": actor.claims },
                "stand": state_of(state, &subject),
                "nu": iso(nu),
            });
            let out = call(state, host, &m.id, "verwerk", input, nu)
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
            let commits: Vec<Value> = out["commits"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|c| !c.is_null())
                .cloned()
                .collect();
            match commits {
                c if !c.is_empty() => envelope["data"] = json!({ "commits": c }),
                _ => {
                    return Err(SubmitError::Module(ModuleError::Failed {
                        module: m.id.clone(),
                        message: format!("verwerk gaf geen commits en geen weigering voor {ty}"),
                    }))
                }
            }
        }
    }
    state
        .register
        .submit_with(actor, envelope, &trust)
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
        if h.is_null() {
            continue;
        }
        let envelope = json!({
            "specversion": "1.0",
            "id": format!("{}:{cause}:{i}", m.id),
            "source": m.source(),
            "type": h["type"],
            "subject": h["subject"],
            // The module's clock goes along: whoever reacts to this sees the same moment.
            "time": iso(nu),
            "data": h.get("data").cloned().unwrap_or(json!({})),
        });
        if let Err(e) = submit_by(state, &me, envelope, nu, Some(m)).await {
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
            match call(&state, &host, &m.id, "reageer", input, nu).await {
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
        let me = module_actor(m);
        let filter = json!({ "op": "and", "args": [
            { "op": "=", "args": [ { "property": "module" }, m.id ] },
            { "op": "=", "args": [ { "property": "status" }, "gepland" ] },
            { "op": "<=", "args": [ { "property": "op" }, iso(nu) ] },
        ] });
        let due = match state.register.query(
            &me,
            &QueryRequest {
                type_name: "openevents.wekker".into(),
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
            match call(state, &host, &m.id, "wekker", input, nu).await {
                Ok(out) => {
                    act(state, m, &out, &subject, nu).await;
                    let envelope = json!({
                        "specversion": "1.0",
                        "id": format!("{}:{subject}:afgegaan:{}", m.id, w["op"].as_str().unwrap_or("")),
                        "source": m.source(),
                        "type": "openevents.wekker.afgegaan",
                        "subject": subject,
                        "time": iso(nu),
                        "data": { "commits": [ { "resourceId": subject,
                            "patch": { "status": "afgegaan", "afgegaanOp": iso(nu) } } ] },
                    });
                    match submit_by(state, &me, envelope, nu, Some(m)).await {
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

#[derive(Deserialize)]
pub struct Wat {
    subject: Option<String>,
    profile: Option<String>,
}

/// `GET /handelingen?subject=<s>` (or `?profile=<id>` for what you can start): the
/// handelingen you may do now, with title and input schema, so that a portal or a
/// werkvoorraad can show the buttons and build the forms without code per domain. The
/// profile's rules decide first; a module with a `mogelijk` hook narrows it by state.
pub async fn handelingen(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(w): Query<Wat>,
) -> Response {
    let a = match reader(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    match mogelijke(
        &state,
        &a,
        w.subject.as_deref(),
        w.profile.as_deref(),
        Utc::now(),
    )
    .await
    {
        Ok(list) => Json(json!({ "subject": w.subject, "handelingen": list })).into_response(),
        Err(r) => r,
    }
}

/// What [`handelingen`] answers, for use in-process (tests, a UI).
pub async fn mogelijke(
    state: &AppState,
    a: &Actor,
    subject: Option<&str>,
    profile: Option<&str>,
    nu: DateTime<Utc>,
) -> Result<Vec<Value>, Response> {
    let subject = subject.unwrap_or_default().to_string();
    let record = state
        .register
        .load_record(&subject)
        .ok()
        .flatten()
        .filter(|r| !r.deleted);
    if record.is_some() {
        match state.register.may_read_subject(&subject, a) {
            Ok(true) => {}
            Ok(false) => return Err(error_response(RegisterError::NotFound)),
            Err(e) => return Err(error_response(e)),
        }
    }
    let profiles: Vec<String> = match (profile, &record) {
        (Some(p), _) => vec![p.to_string()],
        (None, Some(r)) => state
            .register
            .profile_of_type(&r.type_name)
            .into_iter()
            .collect(),
        (None, None) => {
            return Err(problem(
                StatusCode::BAD_REQUEST,
                "Bad request",
                "Give an existing subject, or a profile for what you can start.",
                None,
            ))
        }
    };
    let mut list = state
        .register
        .possible_handelingen(a, &subject, &profiles)
        .map_err(error_response)?;
    if let Some(host) = &state.modules {
        let stand = record
            .as_ref()
            .map(|r| r.representation())
            .unwrap_or(Value::Null);
        let mut deciders: Vec<String> = list
            .iter()
            .filter_map(|h| h["module"].as_str().map(String::from))
            .collect();
        deciders.sort();
        deciders.dedup();
        for mid in deciders {
            let input = json!({
                "actor": { "id": a.id, "claims": a.claims },
                "stand": stand, "subject": subject, "nu": iso(nu),
            });
            match call(state, host, &mid, "mogelijk", input, nu).await {
                Ok(Value::Array(ok)) => {
                    let ok: Vec<&str> = ok.iter().filter_map(|v| v.as_str()).collect();
                    list.retain(|h| {
                        h["module"].as_str() != Some(mid.as_str())
                            || h["type"].as_str().is_some_and(|t| ok.contains(&t))
                    });
                }
                Ok(_) => {}
                Err(e) => tracing::warn!("{e}"),
            }
        }
    }
    Ok(list)
}

#[derive(Deserialize)]
pub struct VraagPad {
    module: String,
    vraag: String,
}

/// `POST /modules/{module}/vragen/{vraag}`: ask a module something without changing
/// anything: which organisation a melding belongs to, what the leges will be, when the
/// beslistermijn ends. The same code that decides also answers, so a portal or a form
/// needs no copy of the rules. The module declares its questions under `vragen` in
/// module.json. It answers with its own rights, so it must only return what the asker
/// may know.
pub async fn vraag(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(p): axum::extract::Path<VraagPad>,
    body: Option<Json<Value>>,
) -> Response {
    let a = match reader(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let data = body.map(|Json(v)| v).unwrap_or(Value::Null);
    match vraag_aan(&state, &a, &p.module, &p.vraag, data, Utc::now()).await {
        Ok(v) => Json(v).into_response(),
        Err(r) => r,
    }
}

/// What [`vraag`] answers, for use in-process (tests, a UI).
pub async fn vraag_aan(
    state: &AppState,
    a: &Actor,
    module: &str,
    naam: &str,
    data: Value,
    nu: DateTime<Utc>,
) -> Result<Value, Response> {
    let not_found = || {
        problem(
            StatusCode::NOT_FOUND,
            "Not found",
            "No such module or question.",
            None,
        )
    };
    let Some(host) = &state.modules else {
        return Err(not_found());
    };
    let Some(m) = host.get(module) else {
        return Err(not_found());
    };
    if m.raw["vragen"].get(naam).is_none() {
        return Err(not_found());
    }
    let input = json!({
        "vraag": naam, "data": data, "nu": iso(nu),
        "actor": { "id": a.id, "claims": a.claims },
    });
    match call(state, host, module, "vraag", input, nu).await {
        Ok(v) => match v.get("fout").and_then(|f| f.as_str()) {
            Some(f) => Err(problem(
                StatusCode::UNPROCESSABLE_ENTITY,
                "Unprocessable",
                f,
                None,
            )),
            None => Ok(v),
        },
        Err(e) => Err(SubmitError::Module(e).into_response()),
    }
}
