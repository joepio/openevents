//! Signalen's public API on the openbareruimte module: the categories, a melding
//! without login (with e-mailadres), its status, and the vraag "voorstel" over HTTP.

use std::sync::Arc;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::Router;
use http_body_util::BodyExt;
use openevents_core::kv::MemoryStore;
use openevents_core::Register;
use openevents_modules::ModuleHost;
use openevents_server::auth::{AuthConfig, Tickets};
use openevents_server::{router, AppState};
use serde_json::{json, Value};
use tower::ServiceExt;

const BEHEER: &str = "dev:https://id.example.nl/bea|rol=beheerder";
const AHMED: &str = "dev:https://id.example.nl/ahmed|rol=medewerker|team=buitenruimte";
const PRIYA: &str = "dev:https://id.example.nl/priya|rol=inwoner";

fn root(p: &str) -> String {
    format!("{}/../../{p}", env!("CARGO_MANIFEST_DIR"))
}

async fn app() -> Router {
    let wasm = std::fs::read(root("modules/js-runner.wasm"))
        .expect("build modules/js-runner first: modules/js-runner/build.sh");
    let mut host = ModuleHost::new(&wasm).unwrap();
    host.load_dir(std::path::Path::new(&root("examples/modules")))
        .unwrap();
    let state = AppState {
        register: Arc::new(Register::open(Arc::new(MemoryStore::new())).unwrap()),
        auth: AuthConfig {
            dev_auth: true,
            ..Default::default()
        },
        tickets: Arc::new(Tickets::default()),
        schemas: Arc::new(openevents_server::schemas::Schemas::new(None)),
        notificaties: vec![],
        klantinteracties: None,
        brp: None,
        dso: None,
        modules: Some(Arc::new(host)),
    };
    openevents_server::modules::install(&state).await;
    router(state)
}

async fn call(
    app: &Router,
    method: &str,
    uri: &str,
    token: Option<&str>,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let mut req = Request::builder()
        .method(method)
        .uri(uri)
        .header("content-type", "application/json");
    if let Some(t) = token {
        req = req.header("authorization", format!("Bearer {t}"));
    }
    let req = req
        .body(
            body.map(|b| Body::from(b.to_string()))
                .unwrap_or_else(Body::empty),
        )
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

#[tokio::test]
async fn signalen_melding_zonder_login() {
    let app = app().await;
    let (s, _) = call(&app, "POST", "/events", Some(BEHEER), Some(json!({
        "specversion": "1.0", "id": "b1", "source": "urn:test", "type": "nl.vng.openbareruimte.beheerder.vastgesteld",
        "subject": "urn:beheerder:prorail",
        "data": { "commits": [ { "resourceId": "urn:beheerder:prorail", "type": "nl.vng.openbareruimte.beheerder",
          "resourceData": { "naam": "ProRail", "organisatie": "urn:org:prorail", "minLon": 5.11, "maxLon": 5.115, "minLat": 52.08, "maxLat": 52.10 } } ] },
    }))).await;
    assert_eq!(s, StatusCode::CREATED, "beheerder vastleggen");

    let (s, cats) = call(
        &app,
        "GET",
        "/signals/v1/public/terms/categories",
        None,
        None,
    )
    .await;
    assert_eq!(s, StatusCode::OK);
    let afval = cats["results"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["slug"] == "afval")
        .unwrap();
    let zwerfvuil = afval["sub_categories"][0]["_links"]["self"]["href"]
        .as_str()
        .unwrap()
        .to_string();
    assert!(zwerfvuil.ends_with("/terms/categories/afval/sub_categories/veeg-zwerfvuil"));

    let melding = |lon: f64, email: &str| {
        json!({
            "text": "Vuilniszakken naast de container", "source": "online",
            "location": { "geometrie": { "type": "Point", "coordinates": [lon, 52.09] },
              "address": { "openbare_ruimte": "Stationsweg", "huisnummer": 3, "woonplaats": "Demodam" } },
            "category": { "sub_category": zwerfvuil }, "reporter": { "email": email, "sharing_allowed": false },
            "incident_date_start": "2027-03-01T09:00:00+01:00",
        })
    };
    let (s, sig) = call(
        &app,
        "POST",
        "/signals/v1/public/signals/",
        None,
        Some(melding(5.13, "bewoner@example.org")),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{sig}");
    assert_eq!(sig["status"]["state"], "m");
    assert!(sig["_display"].as_str().unwrap().starts_with("SIG-"));
    let uuid = sig["signal_id"].as_str().unwrap().to_string();

    // De medewerker ziet hem, met het e-mailadres, in de gewone werkvoorraad.
    let (s, m) = call(
        &app,
        "GET",
        &format!("/subjects/urn:uuid:{uuid}"),
        Some(AHMED),
        None,
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{m}");
    let m = if m.get("state").is_some() {
        m["state"].clone()
    } else {
        m
    };
    assert_eq!(m["kanaal"], "signalen");
    assert_eq!(m["categorie"], "zwerfvuil");
    assert_eq!(m["adres"], "Stationsweg 3, Demodam");
    assert_eq!(m["email"], "bewoner@example.org");

    let (s, _) = call(&app, "POST", "/events", Some(AHMED), Some(json!({
        "specversion": "1.0", "id": "a1", "source": "urn:test", "type": "nl.vng.openbareruimte.melding.opgepakt",
        "subject": format!("urn:uuid:{uuid}"), "data": {},
    }))).await;
    assert_eq!(s, StatusCode::CREATED);
    let (_, sig) = call(
        &app,
        "GET",
        &format!("/signals/v1/public/signals/{uuid}"),
        None,
        None,
    )
    .await;
    assert_eq!(sig["status"]["state_display"], "In behandeling");

    // Op het spoor: meteen door naar ProRail.
    let (_, sig) = call(
        &app,
        "POST",
        "/signals/v1/public/signals/",
        None,
        Some(melding(5.112, "")),
    )
    .await;
    assert_eq!(sig["status"]["state"], "sent");

    let (s, _) = call(
        &app,
        "POST",
        "/signals/v1/public/signals/",
        None,
        Some(json!({ "text": "x" })),
    )
    .await;
    assert_eq!(s, StatusCode::BAD_REQUEST);
    let (s, _) = call(
        &app,
        "GET",
        "/signals/v1/public/signals/00000000-0000-0000-0000-000000000000",
        None,
        None,
    )
    .await;
    assert_eq!(s, StatusCode::NOT_FOUND);

    // De vraag "voorstel" over HTTP.
    let (s, v) = call(
        &app,
        "POST",
        "/modules/openbareruimte/vragen/voorstel",
        Some(PRIYA),
        Some(json!({ "lon": 5.112, "lat": 52.09, "omschrijving": "afval bij de overweg" })),
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{v}");
    assert_eq!(v["ontvanger"]["naam"], "ProRail");
    assert_eq!(v["categorie"], "zwerfvuil");
    let (s, _) = call(
        &app,
        "POST",
        "/modules/openbareruimte/vragen/bestaat-niet",
        Some(PRIYA),
        Some(json!({})),
    )
    .await;
    assert_eq!(s, StatusCode::NOT_FOUND);
}
