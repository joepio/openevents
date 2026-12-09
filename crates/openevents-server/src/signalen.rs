//! Signalen, "zelf": the public API of Signalen (the meldingen system that started in
//! Amsterdam) on top of the openbareruimte module. Signalen's own meldformulier (and
//! anything else that speaks to `/signals/v1/public/...`) can then report to
//! OpenEvents. What happens with the melding (dubbel, team, termijn, doorsturen,
//! berichten) is decided by the module, exactly as for the meld-app and the KCC.
//!
//! Covered: categories, a new melding, its status. Not (yet): attachments, the
//! questions per category (always empty), the private (medewerker) API, and "ertussen"
//! (passing meldingen on to a real Signalen and following its status).

use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use chrono::Utc;
use openevents_core::Actor;
use serde_json::{json, Value};

use crate::modules::{self, SubmitError};
use crate::AppState;

const MELDING: &str = "nl.vng.openbareruimte.melding";
const GEDAAN: &str = "nl.vng.openbareruimte.melding.gedaan";

/// Our categorie, Signalen's hoofd- and subcategorie (slug and name).
const CATEGORIEEN: &[(&str, &str, &str, &str, &str)] = &[
    (
        "losse-tegel",
        "wegen-verkeer-straatmeubilair",
        "Wegen, verkeer, straatmeubilair",
        "bestrating",
        "Bestrating",
    ),
    (
        "gat-in-weg",
        "wegen-verkeer-straatmeubilair",
        "Wegen, verkeer, straatmeubilair",
        "onderhoud-stoep-straat-en-fietspad",
        "Onderhoud stoep, straat en fietspad",
    ),
    (
        "straatverlichting",
        "wegen-verkeer-straatmeubilair",
        "Wegen, verkeer, straatmeubilair",
        "lantaarnpaal-straatverlichting",
        "Lantaarnpaal straatverlichting",
    ),
    (
        "gevaarlijke-situatie",
        "wegen-verkeer-straatmeubilair",
        "Wegen, verkeer, straatmeubilair",
        "gevaarlijke-situatie",
        "Gevaarlijke situatie",
    ),
    (
        "zwerfvuil",
        "afval",
        "Afval",
        "veeg-zwerfvuil",
        "Veeg- / zwerfvuil",
    ),
    (
        "volle-container",
        "afval",
        "Afval",
        "container-is-vol",
        "Container is vol",
    ),
    (
        "groen",
        "openbaar-groen-en-water",
        "Openbaar groen en water",
        "onderhoud-groen",
        "Onderhoud groen",
    ),
    (
        "graffiti",
        "schoon",
        "Schoon",
        "graffiti-wildplak",
        "Graffiti / wildplak",
    ),
    ("overig", "overig", "Overig", "overig", "Overig"),
];

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/v1/public/terms/categories", get(categories))
        .route("/v1/public/terms/categories/", get(categories))
        .route("/v1/public/questions/", get(questions))
        .route("/v1/public/questions", get(questions))
        .route("/v1/public/signals/", post(create))
        .route("/v1/public/signals", post(create))
        .route("/v1/public/signals/{uuid}", get(read))
        .route("/v1/public/signals/{uuid}/", get(read))
        .route("/v1/public/signals/{uuid}/attachments/", post(attachments))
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
    format!("{}/signals/v1/public", root.trim_end_matches('/'))
}

/// Signalen's public API has no login: the façade reports as itself.
fn facade() -> Actor {
    Actor {
        id: "urn:openevents:facade:signalen".into(),
        claims: json!({ "rol": "signalen" }),
        admin: false,
    }
}

fn problem(status: StatusCode, detail: &str) -> Response {
    (status, Json(json!({ "detail": detail }))).into_response()
}

async fn categories(headers: HeaderMap) -> Json<Value> {
    let b = base(&headers);
    let mut hoofd: Vec<(&str, &str, Vec<Value>)> = vec![];
    for (_, main, main_name, sub, sub_name) in CATEGORIEEN {
        let s = json!({
            "_links": { "self": { "href": format!("{b}/terms/categories/{main}/sub_categories/{sub}") } },
            "_display": sub_name, "name": sub_name, "slug": sub, "is_active": true,
            "description": null, "handling_message": null,
        });
        match hoofd.iter_mut().find(|(m, _, _)| m == main) {
            Some((_, _, subs)) => subs.push(s),
            None => hoofd.push((main, main_name, vec![s])),
        }
    }
    let results: Vec<Value> = hoofd
        .into_iter()
        .map(|(main, name, subs)| {
            json!({
                "_links": { "self": { "href": format!("{b}/terms/categories/{main}") } },
                "_display": name, "name": name, "slug": main, "is_active": true,
                "sub_categories": subs,
            })
        })
        .collect();
    Json(
        json!({ "_links": { "self": { "href": format!("{b}/terms/categories/") } },
        "count": results.len(), "results": results }),
    )
}

async fn questions() -> Json<Value> {
    Json(json!({ "count": 0, "results": [] }))
}

async fn attachments() -> Response {
    problem(
        StatusCode::NOT_IMPLEMENTED,
        "Bijlagen gaan nog niet via deze koppeling; geef foto's mee in de meld-app.",
    )
}

fn categorie_van(url: &str) -> &'static str {
    let sub = url.trim_end_matches('/').rsplit('/').next().unwrap_or("");
    CATEGORIEEN
        .iter()
        .find(|c| c.3 == sub)
        .map(|c| c.0)
        .unwrap_or("overig")
}

fn adres_van(a: &Value) -> Option<String> {
    let s = |k: &str| {
        a[k].as_str()
            .map(String::from)
            .or(a[k].as_i64().map(|n| n.to_string()))
    };
    let straat = [s("openbare_ruimte"), s("huisnummer"), s("huisletter")]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>()
        .join(" ");
    let deel = [Some(straat).filter(|x| !x.is_empty()), s("woonplaats")]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>();
    (!deel.is_empty()).then(|| deel.join(", "))
}

/// A short number for people, like Signalen's "SIG-123".
fn nummer(uuid: &str) -> u64 {
    u64::from_str_radix(&uuid[uuid.len().saturating_sub(8)..], 16).unwrap_or(0) % 1_000_000
}

/// Signalen's states: m gemeld, b in behandeling, ingepland, o afgehandeld, a
/// geannuleerd, reopened heropend, sent extern verzonden.
fn status(m: &Value) -> Value {
    let (state, display) = match m["status"].as_str().unwrap_or("") {
        "gemeld" | "gekoppeld" => ("m", "Gemeld"),
        "in-behandeling" => ("b", "In behandeling"),
        "ingepland" => ("ingepland", "Ingepland"),
        "afgehandeld" => ("o", "Afgehandeld"),
        "geannuleerd" => ("a", "Geannuleerd"),
        "heropend" => ("reopened", "Heropend"),
        "doorgestuurd" => ("sent", "Extern: verzonden"),
        _ => ("m", "Gemeld"),
    };
    json!({ "state": state, "state_display": display })
}

fn detail(headers: &HeaderMap, uuid: &str, m: &Value) -> Value {
    let n = nummer(uuid);
    json!({
        "_links": { "self": { "href": format!("{}/signals/{uuid}", base(headers)) } },
        "_display": format!("SIG-{n}"),
        "id": n,
        "id_display": format!("SIG-{n}"),
        "signal_id": uuid,
        "status": status(m),
        "created_at": m["gemeld"],
        "updated_at": m["_meta"]["updated"].as_str().or(m["gemeld"].as_str()),
        "incident_date_start": m["gemeld"],
        "incident_date_end": null,
    })
}

async fn create(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(b): Json<Value>,
) -> Response {
    let coords = &b["location"]["geometrie"]["coordinates"];
    let (Some(lon), Some(lat)) = (coords[0].as_f64(), coords[1].as_f64()) else {
        return problem(
            StatusCode::BAD_REQUEST,
            "location.geometrie.coordinates [lon, lat] is verplicht.",
        );
    };
    let Some(text) = b["text"].as_str().filter(|t| !t.trim().is_empty()) else {
        return problem(StatusCode::BAD_REQUEST, "text is verplicht.");
    };
    let mut data = json!({
        "categorie": categorie_van(b["category"]["sub_category"].as_str().unwrap_or("")),
        "omschrijving": text, "lon": lon, "lat": lat,
    });
    if let Some(a) = adres_van(&b["location"]["address"]) {
        data["adres"] = json!(a);
    }
    if let Some(e) = b["reporter"]["email"].as_str().filter(|e| e.contains('@')) {
        data["email"] = json!(e);
    }
    let uuid = uuid::Uuid::now_v7().to_string();
    data["externId"] = json!(format!("SIG-{}", nummer(&uuid)));
    let subject = format!("urn:uuid:{uuid}");
    let event = json!({
        "specversion": "1.0", "id": uuid::Uuid::now_v7().to_string(),
        "source": "urn:openevents:facade:signalen", "type": GEDAAN,
        "subject": subject, "data": data,
    });
    match modules::submit(&state, &facade(), event, Utc::now()).await {
        Ok(_) => {}
        Err(SubmitError::Register(e)) => {
            return problem(StatusCode::BAD_REQUEST, &e.to_string());
        }
        Err(e) => return e.into_response(),
    }
    let m = state
        .register
        .load_record(&subject)
        .ok()
        .flatten()
        .map(|r| r.representation())
        .unwrap_or(Value::Null);
    (StatusCode::CREATED, Json(detail(&headers, &uuid, &m))).into_response()
}

async fn read(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(uuid): Path<String>,
) -> Response {
    let subject = format!("urn:uuid:{uuid}");
    match state.register.load_record(&subject).ok().flatten() {
        Some(r) if r.type_name == MELDING && !r.deleted => {
            Json(detail(&headers, &uuid, &r.representation())).into_response()
        }
        _ => problem(StatusCode::NOT_FOUND, "Niet gevonden."),
    }
}
