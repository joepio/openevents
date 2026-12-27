//! HTTP API of OpenEvents (docs/architectuur.md, "API-oppervlak").

// axum handlers return `Result<_, Response>`; boxing it everywhere adds noise.
#![allow(clippy::result_large_err)]

mod adressen;
pub mod auth;
pub mod backup;
mod bestanden;
pub mod bijlagen;
mod brieven;
pub mod brp;
mod diensten;
pub mod dso;
pub mod formulieren;
pub mod gesprekken;
pub mod klantinteracties;
pub mod meldingen;
pub mod metrics;
pub mod mijn;
pub mod modules;
pub mod notificaties;
pub mod openapi;
pub mod opslag;
pub mod pseudonym;
pub mod schemas;
pub mod signalen;
mod start;

use std::collections::HashMap;
use std::convert::Infallible;
use std::sync::Arc;

use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use futures_util::{Stream, StreamExt};
use openevents_core::{Actor, EventFilter, QueryRequest, Register, RegisterError, SearchRequest};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::broadcast::error::RecvError;

use crate::auth::{AuthConfig, Tickets};
use crate::notificaties::NotificatiesConfig;

#[derive(Clone)]
pub struct AppState {
    pub register: Arc<Register>,
    pub auth: AuthConfig,
    pub tickets: Arc<Tickets>,
    /// `POST /notificaties`, only when configured.
    /// ZGW sources (Notificaties adapter); a notificatie is matched by its auth.
    pub notificaties: Vec<Arc<NotificatiesConfig>>,
    /// Shared JSON Schemas that profiles refer to (`$ref` to the VNG API Lab).
    pub schemas: Arc<schemas::Schemas>,
    /// Klantinteracties façade in mode ertussen: Open Klant behind it. `None` is zelf.
    pub klantinteracties: Option<Arc<klantinteracties::Upstream>>,
    /// Domain logic per zaaktype (docs/modules.md); `None` without modules.
    pub modules: Option<Arc<openevents_modules::ModuleHost>>,
    /// Raadplegen van de BRP (docs/brp.md); `None` when not connected.
    pub brp: Option<Arc<brp::Brp>>,
    /// De DSO-koppeling (docs/dso.md); `None` when not connected.
    pub dso: Option<Arc<dso::Dso>>,
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/", get(index))
        .route("/health", get(health))
        .route("/metrics", get(metrics))
        .route("/me", get(get_me))
        .route("/events", get(get_events).post(post_events))
        .route("/events/tickets", post(post_ticket))
        .route("/notificaties", post(post_notificatie))
        .route(
            "/subjects/{subject}",
            get(get_subject).delete(delete_subject),
        )
        .route("/subjects/{subject}/events", get(get_timeline))
        .route("/subjects/{subject}/related", get(get_related))
        .route("/subjects/{subject}/audit", get(get_audit))
        .route("/query", post(post_query))
        .route("/zoeken", post(post_zoeken))
        .route("/retention", get(get_retention))
        .route("/retention/{subject}", get(get_retention_of))
        .route("/profiles", get(list_profiles))
        .route("/profiles/{id}", get(get_profile).put(put_profile))
        .route("/profiles/{id}/openapi.json", get(get_profile_openapi))
        .route("/mijn/zaken/zaken", get(mijn::list_zaken))
        .route("/mijn/zaken/zaken/{uuid}", get(mijn::get_zaak))
        .route("/mijn/taken/taken", get(mijn::list_taken))
        .route("/mijn/taken/taken/{uuid}", get(mijn::get_taak))
        .route("/mijnoverheid", get(mijnoverheid))
        .route("/mijnoverheid/", get(mijnoverheid))
        .route("/formulieren", get(formulieren_ui))
        .route("/formulieren/", get(formulieren_ui))
        .route("/werkplek", get(werkplek))
        .merge(brieven::routes())
        .merge(brp::routes())
        .merge(dso::routes())
        .merge(diensten::routes())
        .merge(meldingen::routes())
        .route("/feedback.js", get(feedback_js))
        .route("/werkplek/", get(werkplek))
        .route("/ui", get(ui))
        .route("/ui/", get(ui))
        .route("/ui/config", get(ui_config))
        .nest("/formulieren/api/v1", formulieren::routes())
        .nest("/gesprekken/api/v1", gesprekken::routes())
        .nest("/klantinteracties", klantinteracties::routes())
        .nest("/signals", signalen::routes())
        .route("/modules", get(modules::list))
        .route("/modules/wekkers", post(modules::wekkers))
        .route("/handelingen", get(modules::handelingen))
        .route(
            "/bijlagen",
            post(bijlagen::upload).layer(axum::extract::DefaultBodyLimit::max(bijlagen::MAX_BYTES)),
        )
        .route("/bijlagen/{id}", get(bijlagen::download))
        .route("/bijlagen/{id}/inhoud", get(bijlagen::inhoud))
        .route("/werkplek/adres", get(adressen::zoek))
        .route("/bestanden/upload-sessie", post(bestanden::sessie))
        .route("/bestanden/{id}", get(bestanden::bestand))
        .route(
            "/bestanden/{id}/inhoud",
            get(bestanden::inhoud)
                .put(bestanden::zet)
                .layer(axum::extract::DefaultBodyLimit::max(bijlagen::MAX_BYTES)),
        )
        .route("/modules/{module}/vragen/{vraag}", post(modules::vraag))
        .layer(axum::middleware::from_fn(meldingen::bewaak))
        .with_state(state)
}

// ---------- errors ----------

pub(crate) fn problem(
    status: StatusCode,
    title: &str,
    detail: &str,
    params: Option<Value>,
) -> Response {
    let mut body = json!({ "type": "about:blank", "title": title, "status": status.as_u16(), "detail": detail });
    if let Some(p) = params {
        body["invalidParams"] = p;
    }
    let mut res = (status, body.to_string()).into_response();
    res.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/problem+json"),
    );
    res
}

fn error_response(e: RegisterError) -> Response {
    match e {
        RegisterError::Invalid(detail, params) => problem(
            StatusCode::UNPROCESSABLE_ENTITY,
            "Rejected, nothing stored",
            &detail,
            Some(json!(params)),
        ),
        // One answer without details, so callers cannot probe what exists (A3).
        RegisterError::Forbidden => {
            problem(StatusCode::FORBIDDEN, "Forbidden", "Not allowed.", None)
        }
        RegisterError::NotFound => problem(StatusCode::NOT_FOUND, "Not found", "Not found.", None),
        RegisterError::Stale(params) => problem(
            StatusCode::PRECONDITION_FAILED,
            "Changed in the meantime",
            "previousCommit does not match the last commit.",
            Some(json!(params)),
        ),
        RegisterError::Conflict(detail) => problem(StatusCode::CONFLICT, "Conflict", &detail, None),
        RegisterError::Storage(e) => {
            tracing::error!("{e}");
            problem(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Storage error",
                "Try again later.",
                None,
            )
        }
    }
}

fn unauthorized() -> Response {
    let mut res = problem(
        StatusCode::UNAUTHORIZED,
        "Unauthorized",
        "A valid bearer token is required.",
        None,
    );
    res.headers_mut()
        .insert(header::WWW_AUTHENTICATE, HeaderValue::from_static("Bearer"));
    res
}

#[allow(clippy::result_large_err)]
/// The actor of a request that writes: dev tokens are refused when they are read-only.
pub(crate) async fn writer(state: &AppState, headers: &HeaderMap) -> Result<Actor, Response> {
    if !state.auth.may_write(headers) {
        return Err(problem(
            StatusCode::FORBIDDEN,
            "Read only",
            "Persona's zijn hier alleen om te bekijken. Log in om iets te doen.",
            None,
        ));
    }
    actor(state, headers).await
}

pub(crate) async fn actor(state: &AppState, headers: &HeaderMap) -> Result<Actor, Response> {
    state
        .auth
        .from_headers(headers)
        .await
        .ok_or_else(unauthorized)
}

// ---------- handlers ----------

/// A visitor gets the start page with all screens; an API client gets JSON, as before.
async fn index(State(state): State<AppState>, headers: HeaderMap) -> Response {
    let html = headers
        .get(header::ACCEPT)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|a| a.contains("text/html"));
    let mut res = if html {
        start::pagina(&state)
    } else {
        Json(json!({
            "name": "OpenEvents",
            "version": env!("CARGO_PKG_VERSION"),
            "links": {
                "events": "/events",
                "query": "/query",
                "zoeken": "/zoeken",
                "profiles": "/profiles",
                "docs": "https://github.com/joepio/openevents/tree/main/docs"
            }
        }))
        .into_response()
    };
    res.headers_mut()
        .insert(header::VARY, HeaderValue::from_static("Accept"));
    res
}

async fn post_events(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Option<Json<Value>>,
) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let Some(Json(body)) = body else {
        return problem(
            StatusCode::BAD_REQUEST,
            "Bad request",
            "Body must be JSON (a CloudEvent).",
            None,
        );
    };
    if let Value::Array(events) = body {
        return post_batch(&state, &actor, events).await;
    }
    match modules::submit(&state, &actor, body, chrono::Utc::now()).await {
        Ok(ok) => {
            let mut res = (StatusCode::CREATED, Json(ok.body)).into_response();
            if ok.replayed {
                res.headers_mut()
                    .insert("Idempotent-Replayed", HeaderValue::from_static("true"));
            }
            res
        }
        Err(e) => e.into_response(),
    }
}

/// Most events in one batch.
pub const MAX_BATCH: usize = 500;

/// A batch (`application/cloudevents-batch+json`, a JSON array): every event is handled
/// on its own, in order, as if it was posted alone. The answer lists the outcome per
/// event. All or nothing is what `json.commit.transaction` is for.
async fn post_batch(state: &AppState, actor: &Actor, events: Vec<Value>) -> Response {
    if events.len() > MAX_BATCH {
        return problem(
            StatusCode::PAYLOAD_TOO_LARGE,
            "Batch too large",
            &format!("At most {MAX_BATCH} events per batch."),
            None,
        );
    }
    let mut results = Vec::with_capacity(events.len());
    let (mut ok, mut failed) = (0, 0);
    for ev in events {
        let id = ev.get("id").cloned().unwrap_or(Value::Null);
        match modules::submit(state, actor, ev, chrono::Utc::now()).await {
            Ok(r) => {
                ok += 1;
                results.push(
                    json!({ "id": id, "status": 201, "replayed": r.replayed, "body": r.body }),
                );
            }
            Err(e) => {
                failed += 1;
                let res = e.into_response();
                let status = res.status().as_u16();
                let bytes = axum::body::to_bytes(res.into_body(), 64 * 1024)
                    .await
                    .unwrap_or_default();
                let problem: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
                results.push(json!({ "id": id, "status": status, "problem": problem }));
            }
        }
    }
    let status = if failed == 0 {
        StatusCode::OK
    } else {
        StatusCode::MULTI_STATUS
    };
    (
        status,
        Json(json!({ "stored": ok, "failed": failed, "results": results })),
    )
        .into_response()
}

/// Ready when the store answers.
async fn health(State(state): State<AppState>) -> Response {
    match state.register.head() {
        Ok(_) => "ok".into_response(),
        Err(e) => (StatusCode::SERVICE_UNAVAILABLE, e.to_string()).into_response(),
    }
}

/// Prometheus metrics (no personal data: counts and times only).
async fn metrics(State(state): State<AppState>) -> Response {
    let head = state.register.head().unwrap_or(0);
    let last = state
        .register
        .last_event()
        .ok()
        .flatten()
        .and_then(|e| e["time"].as_str().map(String::from))
        .and_then(|t| chrono::DateTime::parse_from_rfc3339(&t).ok())
        .map(|t| t.timestamp().max(0) as u64);
    (
        [(header::CONTENT_TYPE, "text/plain; version=0.0.4")],
        metrics::render(head, last, state.register.stream_clients()),
    )
        .into_response()
}

async fn post_notificatie(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Option<Json<notificaties::Notificatie>>,
) -> Response {
    if state.notificaties.is_empty() {
        return error_response(RegisterError::NotFound);
    }
    let auth = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok());
    let Some(cfg) = state.notificaties.iter().find(|c| c.authorized(auth)) else {
        return unauthorized();
    };
    let Some(Json(n)) = body else {
        return problem(
            StatusCode::BAD_REQUEST,
            "Bad request",
            "Body must be a ZGW notificatie.",
            None,
        );
    };
    let what = format!("{} {} {}", n.kanaal, n.resource, n.actie);
    match notificaties::handle(cfg, &state.register, n).await {
        Ok(notificaties::Outcome::Stored) => {
            tracing::info!("notificatie stored: {what}");
            metrics::notificatie("stored");
            StatusCode::NO_CONTENT.into_response()
        }
        Ok(notificaties::Outcome::Ignored(why)) => {
            tracing::debug!("notificatie ignored: {why}");
            metrics::notificatie("ignored");
            StatusCode::NO_CONTENT.into_response()
        }
        // Open Notificaties retries on an error, which is what we want here.
        Err(e) => {
            tracing::warn!("notificatie failed: {e}");
            metrics::notificatie("failed");
            problem(
                StatusCode::BAD_GATEWAY,
                "Notificatie not processed",
                &e,
                None,
            )
        }
    }
}

async fn post_ticket(State(state): State<AppState>, headers: HeaderMap) -> Response {
    match actor(&state, &headers).await {
        Ok(a) => Json(
            json!({ "ticket": state.tickets.issue(a), "expiresIn": auth::TICKET_TTL.as_secs() }),
        )
        .into_response(),
        Err(r) => r,
    }
}

#[derive(Deserialize, Default)]
struct EventsParams {
    after: Option<String>,
    limit: Option<usize>,
    #[serde(rename = "type")]
    type_prefix: Option<String>,
    subject: Option<String>,
    ticket: Option<String>,
    format: Option<String>,
}

fn parse_cursor(s: Option<&str>) -> u64 {
    s.and_then(|v| v.trim().parse().ok()).unwrap_or(0)
}

async fn get_events(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(p): Query<EventsParams>,
) -> Response {
    let actor = match (&p.ticket, state.auth.from_headers(&headers).await) {
        (_, Some(a)) => a,
        (Some(t), None) => match state.tickets.redeem(t) {
            Some(a) => a,
            None => return unauthorized(),
        },
        (None, None) => return unauthorized(),
    };
    let filter = EventFilter {
        type_prefix: p.type_prefix.clone(),
        subject: p.subject.clone(),
    };
    let wants_sse = p.format.as_deref() != Some("json")
        && headers
            .get(header::ACCEPT)
            .and_then(|v| v.to_str().ok())
            .map(|v| v.contains("text/event-stream"))
            .unwrap_or(false);
    if !wants_sse {
        let after = parse_cursor(p.after.as_deref());
        return match state
            .register
            .list_events(&actor, after, p.limit.unwrap_or(50), &filter)
        {
            Ok((events, cursor)) => {
                let head = state.register.head().unwrap_or(cursor);
                Json(json!({ "events": events, "next": cursor.to_string(), "head": head.to_string(), "hasMore": cursor < head })).into_response()
            }
            Err(e) => error_response(e),
        };
    }
    // SSE: Last-Event-ID is the cursor (ADR-0002). Without one, only new events.
    let last_id = headers
        .get("last-event-id")
        .and_then(|v| v.to_str().ok())
        .map(String::from)
        .or(p.after.clone());
    let start = match last_id {
        Some(id) => parse_cursor(Some(&id)),
        None => state.register.head().unwrap_or(0),
    };
    let lifetime = auth::remaining_lifetime(&actor);
    let end = async move {
        if let Some(duration) = lifetime {
            // Tokio's timer has a bounded range. Reauthenticating after a year
            // also avoids overflow for unusually long-lived credentials.
            tokio::time::sleep(duration.min(std::time::Duration::from_secs(365 * 86400))).await;
        } else {
            std::future::pending::<()>().await;
        }
    };
    Sse::new(event_stream(state.register.clone(), actor, filter, start).take_until(end))
        .keep_alive(KeepAlive::default())
        .into_response()
}

fn sse_event(e: &Value) -> Event {
    let mut ev = Event::default().data(e.to_string());
    if let Some(seq) = e["sequence"].as_str() {
        ev = ev.id(seq);
    }
    ev
}

#[allow(clippy::while_let_loop)]
fn event_stream(
    register: Arc<Register>,
    actor: Actor,
    filter: EventFilter,
    start: u64,
) -> impl Stream<Item = Result<Event, Infallible>> {
    async_stream::stream! {
        // Subscribe first, then catch up from the log, so nothing falls in between.
        let mut rx = register.subscribe();
        let mut last = start;
        loop {
            let (events, cursor) = match register.list_events(&actor, last, 100, &filter) {
                Ok(x) => x,
                Err(_) => break,
            };
            for e in &events {
                yield Ok(sse_event(e));
            }
            last = cursor;
            if events.len() < 100 && cursor >= register.head().unwrap_or(cursor) {
                break;
            }
        }
        let mut cache = HashMap::new();
        loop {
            match rx.recv().await {
                Ok(stored) => {
                    if stored.sequence <= last {
                        continue;
                    }
                    last = stored.sequence;
                    // Rights can change with every event, so check against the current state.
                    cache.clear();
                    if register.event_matches(&stored.event, &filter) {
                        if let Ok(Some(e)) = register.present_event(&stored.event, &actor, &mut cache) {
                            yield Ok(sse_event(&e));
                        }
                    }
                }
                Err(RecvError::Lagged(_)) => {
                    // Fell behind: catch up from the log.
                    loop {
                        let Ok((events, cursor)) = register.list_events(&actor, last, 100, &filter) else { break };
                        for e in &events {
                            yield Ok(sse_event(e));
                        }
                        last = cursor;
                        if events.len() < 100 {
                            break;
                        }
                    }
                }
                Err(RecvError::Closed) => break,
            }
        }
    }
}

/// `GET /me`: who the token says you are, as the register sees it (actor id and claims).
async fn get_me(State(state): State<AppState>, headers: HeaderMap) -> Response {
    match actor(&state, &headers).await {
        Ok(a) => Json(json!({ "id": a.id, "admin": a.admin, "claims": a.claims })).into_response(),
        Err(r) => r,
    }
}

async fn get_subject(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(subject): Path<String>,
) -> Response {
    let actor = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    match state.register.get_subject(&actor, &subject) {
        Ok(v) => Json(v).into_response(),
        Err(e) => error_response(e),
    }
}

#[derive(Deserialize)]
struct PurgeParams {
    #[serde(default)]
    cascade: bool,
}

#[derive(Deserialize)]
struct RetentionParams {
    at: Option<String>,
}

/// What the bewaartermijnen remove at a moment (admin, dry run): `GET /retention?at=2030-01-01T00:00:00Z`.
/// Without `at`: now. The hourly sweep removes the same list with cascade.
async fn get_retention(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(p): Query<RetentionParams>,
) -> Response {
    let Some(actor) = state.auth.from_headers(&headers).await else {
        return unauthorized();
    };
    if !actor.admin {
        return error_response(openevents_core::RegisterError::Forbidden);
    }
    let at = match p.at.as_deref() {
        None => chrono::Utc::now(),
        Some(t) => match chrono::DateTime::parse_from_rfc3339(t) {
            Ok(d) => d.with_timezone(&chrono::Utc),
            Err(_) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({ "title": "at must be RFC 3339" })),
                )
                    .into_response()
            }
        },
    };
    match state.register.expired(at) {
        Ok(list) => Json(json!({ "at": at.to_rfc3339(), "expired": list })).into_response(),
        Err(e) => error_response(e),
    }
}

/// The bewaartermijn of one subject, for whoever may read it:
/// `{"termijn": "10 jaar", "tot": "2037-01-01T..." | null}`, or `{"termijn": null}`.
async fn get_retention_of(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(subject): Path<String>,
) -> Response {
    let actor = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    match state.register.retention_of(&actor, &subject) {
        Ok(None) => Json(json!({ "termijn": null })).into_response(),
        Ok(Some((termijn, tot))) => {
            Json(json!({ "termijn": termijn, "tot": tot.map(|t| t.to_rfc3339()) })).into_response()
        }
        Err(e) => error_response(e),
    }
}

/// Remove a resource for good (admin): state, indexes and the data in its events.
async fn delete_subject(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(subject): Path<String>,
    Query(p): Query<PurgeParams>,
) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    match state.register.purge(&actor, &subject, p.cascade).await {
        Ok(purged) => {
            tracing::info!("purged by {}: {}", actor.id, purged.join(", "));
            metrics::purged(purged.len());
            Json(json!({ "purged": purged })).into_response()
        }
        Err(e) => error_response(e),
    }
}

async fn get_related(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(subject): Path<String>,
) -> Response {
    let actor = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    match state.register.related(&actor, &subject) {
        Ok(results) => Json(json!({ "results": results })).into_response(),
        Err(e) => error_response(e),
    }
}

async fn get_audit(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(subject): Path<String>,
) -> Response {
    let actor = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    match state.register.audit(&actor, &subject) {
        Ok(v) => Json(v).into_response(),
        Err(e) => error_response(e),
    }
}

async fn get_timeline(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(subject): Path<String>,
    Query(p): Query<EventsParams>,
) -> Response {
    let actor = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    match state.register.timeline(
        &actor,
        &subject,
        parse_cursor(p.after.as_deref()),
        p.limit.unwrap_or(50),
    ) {
        Ok(events) => Json(json!({ "events": events })).into_response(),
        Err(e) => error_response(e),
    }
}

/// `POST /query`. Besides what is stored, `include` can also take what the server
/// computes per caller: `{ "handelingen": true }` puts under `_included.handelingen`
/// (or the name in `as`) what the caller may do with each result now, as
/// `GET /handelingen?subject=`. So one query gives a channel or portal everything it
/// shows: the zaken, their berichten and the buttons.
/// Full-text search. A POST, so that a name or address does not end up in access logs.
async fn post_zoeken(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Option<Json<Value>>,
) -> Response {
    let actor = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let req: SearchRequest = match body.map(|Json(b)| serde_json::from_value(b)) {
        Some(Ok(r)) => r,
        _ => {
            return problem(
                StatusCode::BAD_REQUEST,
                "Bad request",
                "Body must be an object with tekst.",
                None,
            )
        }
    };
    match state.register.search(&actor, &req) {
        Ok(mut v) => {
            brieven::zoek(&state, &headers, &req, &mut v).await;
            Json(v).into_response()
        }
        Err(e) => error_response(e),
    }
}

async fn post_query(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Option<Json<Value>>,
) -> Response {
    let actor = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let bad = |detail: &str| problem(StatusCode::BAD_REQUEST, "Bad request", detail, None);
    let Some(Json(mut body)) = body else {
        return bad("Body must be a query object with at least type.");
    };
    // Computed includes are taken out here; the register handles the stored ones.
    let mut computed: Vec<String> = Vec::new();
    if let Some(list) = body.get_mut("include").and_then(|i| i.as_array_mut()) {
        list.retain(|i| {
            if i.get("handelingen").and_then(|h| h.as_bool()) == Some(true) {
                computed.push(i["as"].as_str().unwrap_or("handelingen").to_string());
                false
            } else {
                true
            }
        });
    }
    let req: QueryRequest = match serde_json::from_value(body) {
        Ok(r) => r,
        Err(e) => return bad(&format!("Invalid query: {e}")),
    };
    let mut v = match state.register.query(&actor, &req) {
        Ok(v) => v,
        Err(e) => return error_response(e),
    };
    if !computed.is_empty() {
        let nu = chrono::Utc::now();
        if let Some(results) = v["results"].as_array_mut() {
            for r in results {
                let Some(subject) = r["_meta"]["subject"].as_str().map(String::from) else {
                    continue;
                };
                let h = match modules::mogelijke(&state, &actor, Some(&subject), None, nu).await {
                    Ok(h) => Value::Array(h),
                    Err(resp) => return resp,
                };
                if !r["_included"].is_object() {
                    r["_included"] = json!({});
                }
                for name in &computed {
                    r["_included"][name] = h.clone();
                }
            }
        }
    }
    Json(v).into_response()
}

async fn list_profiles(State(state): State<AppState>) -> Json<Value> {
    Json(json!({ "profiles": state.register.list_profiles() }))
}

async fn get_profile(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.register.get_profile(&id) {
        Some(p) => Json(p).into_response(),
        None => error_response(RegisterError::NotFound),
    }
}

async fn get_profile_openapi(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.register.get_profile(&id) {
        Some(p) => Json(openapi::for_profile(&p)).into_response(),
        None => error_response(RegisterError::NotFound),
    }
}

async fn put_profile(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    body: Option<Json<Value>>,
) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let Some(Json(body)) = body else {
        return problem(
            StatusCode::BAD_REQUEST,
            "Bad request",
            "Body must be a profile (JSON).",
            None,
        );
    };
    // Only an administrator makes the register fetch schemas.
    let body = if actor.admin {
        match state.schemas.resolve_profile(body).await {
            Ok(b) => b,
            Err(e) => {
                return problem(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "Rejected, nothing stored",
                    &format!("Schema could not be loaded: {e}"),
                    None,
                )
            }
        }
    } else {
        body
    };
    match state.register.put_profile(&actor, &id, body) {
        Ok(v) => Json(v).into_response(),
        Err(e) => error_response(e),
    }
}

// ---------- UI ----------

/// One werkplek for medewerkers over all modules: werkvoorraad, zaak, handelingen with
/// forms from the profiles. No code per domain.
async fn werkplek(State(state): State<AppState>) -> Response {
    start::scherm(&state, "/werkplek", include_str!("werkplek.html"))
}

/// Invulpagina for the Formulieren API: stappen, tonenAls, concept, indienen.
async fn formulieren_ui(State(state): State<AppState>) -> Response {
    start::scherm(&state, "/formulieren", include_str!("formulieren.html"))
}

async fn mijnoverheid(State(state): State<AppState>) -> Response {
    start::scherm(&state, "/mijnoverheid", include_str!("mijnoverheid.html"))
}

/// The feedback button and the error report of all screens (docs/beheer.md).
async fn feedback_js() -> impl IntoResponse {
    (
        [
            (header::CONTENT_TYPE, "text/javascript; charset=utf-8"),
            (header::CACHE_CONTROL, "no-cache"),
        ],
        include_str!("feedback.js"),
    )
}

async fn ui(State(state): State<AppState>) -> Response {
    start::scherm(&state, "/ui", include_str!("ui.html"))
}

/// What the UI needs to know. Personas (from the profiles) only in dev mode, because
/// they are logins without a password.
async fn ui_config(State(state): State<AppState>) -> Json<Value> {
    let mut personas = Vec::new();
    if state.auth.dev_auth {
        for admin in &state.auth.admins {
            personas.push(json!({ "id": admin, "label": "Beheerder (ziet alles)", "claims": {}, "admin": true }));
        }
        for p in state.register.list_profiles() {
            if let Some(raw) = p["id"]
                .as_str()
                .and_then(|id| state.register.get_profile(id))
            {
                if let Some(list) = raw["personas"].as_array() {
                    for persona in list {
                        if !personas.iter().any(|x| x["id"] == persona["id"]) {
                            personas.push(persona.clone());
                        }
                    }
                }
            }
        }
    }
    // Login for browser apps such as /mijnoverheid: authorization code with PKCE at the
    // OIDC provider, with a public client. Only the issuer and client id, no secrets.
    let login = match (
        std::env::var("OPENEVENTS_OIDC_ISSUER")
            .ok()
            .filter(|s| !s.is_empty()),
        std::env::var("OPENEVENTS_UI_CLIENT_ID")
            .ok()
            .filter(|s| !s.is_empty()),
    ) {
        (Some(issuer), Some(client_id)) => json!({ "issuer": issuer, "clientId": client_id }),
        _ => Value::Null,
    };
    Json(
        json!({ "briefproef": brieven::proef(state.auth.dev_auth), "sjablonen": brieven::renderer(), "brp": state.brp.as_ref().map(|b| b.soorten()).unwrap_or_default(), "devAuth": state.auth.dev_auth, "devReadOnly": state.auth.dev_read_only, "personas": personas, "login": login, "feedback": meldingen::ui_config() }),
    )
}
