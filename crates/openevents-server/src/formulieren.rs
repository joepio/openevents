//! Formulieren (VNG API Lab, `apis/rest/formulieren/next.yaml`, branch formulieren-opzet)
//! on top of the profiles and modules, to try the lab design in a running app.
//!
//! A formulier is a handeling with a `formulier` block in its profile:
//! - the **gegevensschema** is the handeling's `input` (so the rules a module applies
//!   and the form agree by construction);
//! - the **weergaven** come from the `formulier` block, in the lab's format;
//! - `onderwerp` says on what the handeling goes: `nieuw` (a new zaak, a new urn:uuid)
//!   or `context` (the zaak in the inzending's `context.urn`, for a form a taak asks for).
//!
//! An **inzending** is a resource of type `openevents.inzending` (basis profile) that only
//! its invuller can read. Indienen validates the antwoorden against the gegevensschema
//! and then does the handeling with the antwoorden as data; the module decides. The
//! inzending gets `resultaat.urn` (the zaak). A taak that pointed to this handeling is
//! closed by the module as part of the handeling, so "afronding melden" needs nothing
//! extra here.
//!
//! Mounted at `/formulieren/api/v1`:
//! - `GET /formulieren` (OpenEvents extra: the formulieren there are) and
//!   `GET /formulieren/{id}` (public)
//! - `GET /inzendingen`, `POST /inzendingen`, `GET /inzendingen/{uuid}`,
//!   `PATCH /inzendingen/{uuid}` (merge patch; `status: ingediend` submits)

#![allow(clippy::result_large_err)] // handlers return a ready Response as the error

use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use chrono::Utc;
use openevents_core::{Actor, QueryRequest, RegisterError};
use serde::Deserialize;
use serde_json::{json, Map, Value};

use crate::modules::{self, iso, SubmitError};
use crate::{actor as reader, writer, AppState};

const INZENDING: &str = "openevents.inzending";
const SOURCE: &str = "urn:openevents:formulieren-api";

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/formulieren", get(list_formulieren))
        .route("/formulieren/{id}", get(read_formulier))
        .route("/inzendingen", get(list_inzendingen).post(create))
        .route("/inzendingen/{uuid}", get(read).patch(update))
}

fn base(headers: &HeaderMap) -> String {
    let root = std::env::var("OPENEVENTS_PUBLIC_URL")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            let host = headers
                .get("host")
                .and_then(|h| h.to_str().ok())
                .unwrap_or("localhost");
            format!("http://{host}")
        });
    format!("{}/formulieren/api/v1", root.trim_end_matches('/'))
}

/// Errors as `schemas/fout`: status, title, detail, invalidParams with dotted names.
fn fout(status: StatusCode, title: &str, detail: &str, params: Vec<Value>) -> Response {
    let mut body = json!({ "status": status.as_u16(), "title": title, "detail": detail });
    if !params.is_empty() {
        body["invalidParams"] = json!(params);
    }
    let mut res = (status, Json(body)).into_response();
    res.headers_mut().insert(
        "content-type",
        HeaderValue::from_static("application/problem+json"),
    );
    res
}

/// `/data/vervoer/hulpmiddel` (or `/antwoorden/...`) becomes `vervoer.hulpmiddel`.
fn dotted(name: &str) -> String {
    let rest = name
        .strip_prefix("/data")
        .or_else(|| name.strip_prefix("/antwoorden"))
        .unwrap_or(name);
    rest.trim_start_matches('/').replace('/', ".")
}

fn register_fout(e: RegisterError) -> Response {
    match e {
        RegisterError::Invalid(msg, params) => {
            let list: Vec<Value> = params
                .iter()
                .map(|p| {
                    // A missing gegeven gets the code and a sentence a form can show as is.
                    if p.reason.ends_with("is a required property") {
                        json!({ "name": dotted(&p.name), "code": "required", "reason": "Dit is verplicht." })
                    } else {
                        json!({ "name": dotted(&p.name), "code": p.code, "reason": p.reason })
                    }
                })
                .collect();
            let detail = params
                .iter()
                .find(|p| p.code == "geweigerd")
                .map(|p| p.reason.clone())
                .unwrap_or(msg);
            fout(
                StatusCode::UNPROCESSABLE_ENTITY,
                "De antwoorden zijn niet geldig",
                &detail,
                list,
            )
        }
        RegisterError::Forbidden => fout(
            StatusCode::FORBIDDEN,
            "Niet toegestaan",
            "U mag dit formulier hier niet indienen.",
            vec![],
        ),
        RegisterError::NotFound => fout(StatusCode::NOT_FOUND, "Niet gevonden", "", vec![]),
        other => crate::error_response(other),
    }
}

// ---------- definities ----------

/// A formulier found in a profile: the handeling, its definitie, how to submit.
struct Formulier {
    handeling: String,
    onderwerp: String,
    definitie: Value,
}

fn formulieren(state: &AppState, headers: &HeaderMap) -> Vec<Formulier> {
    let mut out = vec![];
    for p in state.register.list_profiles() {
        let Some(raw) = p["id"]
            .as_str()
            .and_then(|id| state.register.get_profile(id))
        else {
            continue;
        };
        for (naam, a) in raw["actions"].as_object().into_iter().flatten() {
            let f = &a["formulier"];
            let Some(id) = f["id"].as_str() else { continue };
            let definitie = json!({
                "canonicalUrl": format!("{}/formulieren/{id}", base(headers)),
                "versie": f["versie"].as_str().unwrap_or("1"),
                "titel": f.get("titel").cloned().unwrap_or(json!({ "nl": a["title"] })),
                "toelichting": f.get("toelichting").cloned().unwrap_or(Value::Null),
                "status": f["status"].as_str().unwrap_or("actief"),
                "uitgever": f.get("uitgever").cloned().unwrap_or(Value::Null),
                "gegevensschema": gegevensschema(a.get("input")),
                "weergaven": f.get("weergaven").cloned().unwrap_or(json!([])),
                // OpenEvents: welke handeling dit formulier indient.
                "handeling": naam,
            });
            out.push(Formulier {
                handeling: naam.clone(),
                onderwerp: f["onderwerp"].as_str().unwrap_or("nieuw").into(),
                definitie: strip_nulls(definitie),
            });
        }
    }
    out
}

fn gegevensschema(input: Option<&Value>) -> Value {
    let mut s = input
        .cloned()
        .filter(|v| v.is_object())
        .unwrap_or_else(|| json!({ "type": "object" }));
    s["$schema"] = json!("https://json-schema.org/draft/2020-12/schema");
    // Velden voor het KCC (namens) horen niet in het formulier van de inwoner.
    if let Some(p) = s["properties"].as_object_mut() {
        p.remove("namens");
    }
    s
}

fn strip_nulls(v: Value) -> Value {
    match v {
        Value::Object(m) => Value::Object(
            m.into_iter()
                .filter(|(_, v)| !v.is_null())
                .collect::<Map<_, _>>(),
        ),
        other => other,
    }
}

fn vind<'a>(list: &'a [Formulier], id: &str) -> Option<&'a Formulier> {
    list.iter().find(|f| {
        f.definitie["canonicalUrl"]
            .as_str()
            .is_some_and(|u| u.ends_with(&format!("/formulieren/{id}")))
    })
}

fn id_uit(url: &str) -> &str {
    url.trim_end_matches('/').rsplit('/').next().unwrap_or("")
}

async fn list_formulieren(State(state): State<AppState>, headers: HeaderMap) -> Json<Value> {
    let list: Vec<Value> = formulieren(&state, &headers)
        .into_iter()
        .map(|f| {
            json!({ "canonicalUrl": f.definitie["canonicalUrl"], "versie": f.definitie["versie"],
                "titel": f.definitie["titel"], "toelichting": f.definitie["toelichting"],
                "handeling": f.handeling, "onderwerp": f.onderwerp })
        })
        .collect();
    Json(json!({ "results": list }))
}

#[derive(Deserialize)]
pub struct Versie {
    versie: Option<String>,
}

async fn read_formulier(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Query(v): Query<Versie>,
) -> Response {
    let list = formulieren(&state, &headers);
    match vind(&list, &id) {
        // Er is steeds één versie: die uit het geladen profiel.
        Some(f)
            if v.versie
                .as_deref()
                .is_none_or(|x| f.definitie["versie"] == x) =>
        {
            Json(f.definitie.clone()).into_response()
        }
        _ => fout(
            StatusCode::NOT_FOUND,
            "Niet gevonden",
            "Geen formulier met dit id (en deze versie).",
            vec![],
        ),
    }
}

// ---------- inzendingen ----------

fn weergave(headers: &HeaderMap, r: &Value) -> Value {
    let subject = r["_meta"]["subject"].as_str().unwrap_or("");
    let uuid = subject.strip_prefix("urn:uuid:").unwrap_or(subject);
    let mut out = json!({
        "url": format!("{}/inzendingen/{uuid}", base(headers)),
        "uuid": uuid,
        "formulier": r["formulier"],
        "status": r["status"],
        "antwoorden": r["antwoorden"],
        "aangemaakt": r["aangemaakt"],
        "gewijzigd": r["gewijzigd"],
        "ingediend": r.get("ingediend").cloned().unwrap_or(Value::Null),
    });
    for k in ["context", "taak", "resultaat"] {
        if let Some(v) = r.get(k).filter(|v| !v.is_null()) {
            out[k] = v.clone();
        }
    }
    out
}

#[derive(Deserialize)]
pub struct Filter {
    status: Option<String>,
    context: Option<String>,
    formulier: Option<String>,
}

async fn list_inzendingen(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(f): Query<Filter>,
) -> Response {
    let a = match reader(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let mut args = vec![];
    if let Some(s) = &f.status {
        args.push(json!({ "op": "=", "args": [{ "property": "status" }, s] }));
    }
    if let Some(c) = &f.context {
        args.push(json!({ "op": "=", "args": [{ "property": "contextUrn" }, c] }));
    }
    if let Some(u) = &f.formulier {
        args.push(json!({ "op": "=", "args": [{ "property": "formulierId" }, id_uit(u)] }));
    }
    let q = json!({ "type": INZENDING, "mine": true, "pageSize": 200,
        "filter": if args.is_empty() { Value::Null } else { json!({ "op": "and", "args": args }) } });
    let q: QueryRequest = match serde_json::from_value(q) {
        Ok(q) => q,
        Err(e) => {
            return fout(
                StatusCode::BAD_REQUEST,
                "Ongeldig verzoek",
                &e.to_string(),
                vec![],
            )
        }
    };
    match state.register.query(&a, &q) {
        Ok(v) => {
            let mut list: Vec<Value> = v["results"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|r| weergave(&headers, r))
                .collect();
            list.sort_by(|x, y| y["gewijzigd"].as_str().cmp(&x["gewijzigd"].as_str()));
            Json(json!({ "count": list.len(), "results": list })).into_response()
        }
        Err(e) => register_fout(e),
    }
}

/// The inzending, if it is the caller's.
fn eigen(state: &AppState, a: &Actor, uuid: &str) -> Result<Value, Response> {
    let subject = format!("urn:uuid:{uuid}");
    let r = state
        .register
        .load_record(&subject)
        .ok()
        .flatten()
        .filter(|r| r.type_name == INZENDING && !r.deleted)
        .ok_or_else(|| fout(StatusCode::NOT_FOUND, "Niet gevonden", "", vec![]))?
        .representation();
    if r["invuller"].as_str() != Some(a.id.as_str()) && !a.admin {
        // Someone else's inzending does not exist for you.
        return Err(fout(StatusCode::NOT_FOUND, "Niet gevonden", "", vec![]));
    }
    Ok(r)
}

async fn read(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(uuid): Path<String>,
) -> Response {
    let a = match reader(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    match eigen(&state, &a, &uuid) {
        Ok(r) => Json(weergave(&headers, &r)).into_response(),
        Err(r) => r,
    }
}

/// Store (a change of) an inzending on behalf of its invuller.
async fn bewaar(
    state: &AppState,
    a: &Actor,
    subject: &str,
    data: Value,
) -> Result<(), RegisterError> {
    let event = json!({
        "specversion": "1.0", "id": uuid::Uuid::now_v7().to_string(), "source": SOURCE,
        "type": "openevents.inzending.bewaard", "subject": subject, "data": data,
    });
    state
        .register
        .submit_with(a, event, &["openevents.basis".to_string()])
        .await
        .map(|_| ())
}

async fn create(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(b): Json<Value>,
) -> Response {
    let a = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let list = formulieren(&state, &headers);
    let url = b["formulier"]["canonicalUrl"].as_str().unwrap_or("");
    let Some(f) = vind(&list, id_uit(url)) else {
        return fout(
            StatusCode::BAD_REQUEST,
            "Onbekend formulier",
            "formulier.canonicalUrl wijst niet naar een formulier hier.",
            vec![
                json!({ "name": "formulier.canonicalUrl", "code": "unknown", "reason": "onbekend formulier" }),
            ],
        );
    };
    if let Some(v) = b["formulier"]["versie"].as_str() {
        if f.definitie["versie"] != v {
            return fout(
                StatusCode::BAD_REQUEST,
                "Onbekende versie",
                &format!("Alleen versie {} is beschikbaar.", f.definitie["versie"]),
                vec![],
            );
        }
    }
    let context_urn = b["context"]["urn"].as_str().map(String::from);
    if f.onderwerp == "context" && context_urn.is_none() {
        return fout(
            StatusCode::BAD_REQUEST,
            "Context ontbreekt",
            "Dit formulier hoort bij een zaak: geef context.urn mee.",
            vec![
                json!({ "name": "context.urn", "code": "required", "reason": "verplicht voor dit formulier" }),
            ],
        );
    }
    let uuid = uuid::Uuid::now_v7().to_string();
    let subject = format!("urn:uuid:{uuid}");
    let nu = iso(Utc::now());
    let mut data = json!({
        "invuller": a.id, "formulier": { "canonicalUrl": f.definitie["canonicalUrl"], "versie": f.definitie["versie"] },
        "formulierId": id_uit(url), "status": "concept",
        "antwoorden": b.get("antwoorden").filter(|v| v.is_object()).cloned().unwrap_or(json!({})),
        "aangemaakt": nu, "gewijzigd": nu,
    });
    if let Some(c) = &context_urn {
        data["context"] = json!({ "urn": c });
        data["contextUrn"] = json!(c);
    }
    if let Some(t) = b["taak"].as_str() {
        data["taak"] = json!(t);
    }
    if let Err(e) = bewaar(&state, &a, &subject, data).await {
        return register_fout(e);
    }
    if b["status"].as_str() == Some("ingediend") {
        return dien_in(&state, &headers, &a, &uuid).await;
    }
    let r = eigen(&state, &a, &uuid).unwrap_or_default();
    let mut res = (StatusCode::CREATED, Json(weergave(&headers, &r))).into_response();
    if let Ok(loc) = HeaderValue::from_str(&format!("{}/inzendingen/{uuid}", base(&headers))) {
        res.headers_mut().insert("location", loc);
    }
    res
}

async fn update(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(uuid): Path<String>,
    Json(b): Json<Value>,
) -> Response {
    let a = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let r = match eigen(&state, &a, &uuid) {
        Ok(r) => r,
        Err(r) => return r,
    };
    if r["status"] != "concept" {
        return fout(
            StatusCode::CONFLICT,
            "Al ingediend",
            "Een ingediende inzending verandert niet meer.",
            vec![],
        );
    }
    if let Some(p) = b.get("antwoorden").filter(|p| p.is_object()) {
        let data = json!({ "antwoorden": p, "gewijzigd": iso(Utc::now()) });
        if let Err(e) = bewaar(&state, &a, &format!("urn:uuid:{uuid}"), data).await {
            return register_fout(e);
        }
    }
    if b["status"].as_str() == Some("ingediend") {
        return dien_in(&state, &headers, &a, &uuid).await;
    }
    match eigen(&state, &a, &uuid) {
        Ok(r) => Json(weergave(&headers, &r)).into_response(),
        Err(r) => r,
    }
}

/// Indienen: the handeling of the formulier with the antwoorden as data. The profile
/// checks the antwoorden against the gegevensschema and the rule, the module decides.
async fn dien_in(state: &AppState, headers: &HeaderMap, a: &Actor, uuid: &str) -> Response {
    let r = match eigen(state, a, uuid) {
        Ok(r) => r,
        Err(r) => return r,
    };
    let list = formulieren(state, headers);
    let Some(f) = vind(&list, r["formulierId"].as_str().unwrap_or("")) else {
        return fout(
            StatusCode::CONFLICT,
            "Formulier bestaat niet meer",
            "",
            vec![],
        );
    };
    let onderwerp = match f.onderwerp.as_str() {
        "context" => r["contextUrn"].as_str().unwrap_or("").to_string(),
        _ => format!("urn:uuid:{}", uuid::Uuid::now_v7()),
    };
    let event = json!({
        "specversion": "1.0", "id": format!("inzending-{uuid}"), "source": SOURCE,
        "type": f.handeling, "subject": onderwerp, "data": r["antwoorden"],
    });
    let nu = Utc::now();
    match modules::submit(state, a, event, nu).await {
        Ok(_) => {}
        Err(SubmitError::Register(e)) => return register_fout(e),
        Err(e) => return e.into_response(),
    }
    let data = json!({ "status": "ingediend", "ingediend": iso(nu), "gewijzigd": iso(nu),
        "resultaat": { "urn": onderwerp } });
    if let Err(e) = bewaar(state, a, &format!("urn:uuid:{uuid}"), data).await {
        return register_fout(e);
    }
    match eigen(state, a, uuid) {
        Ok(r) => Json(weergave(headers, &r)).into_response(),
        Err(r) => r,
    }
}
