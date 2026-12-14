//! Formulieren API (VNG API Lab `next`) on the wmo module: definities from the profile,
//! a concept inzending, validation errors per gegeven, indienen as handeling, and the
//! persoonlijk-plan formulier that closes the inwoner's taak.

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

const JAN: &str = "dev:https://id.example.nl/jan|rol=inwoner";
const KAREL: &str = "dev:https://id.example.nl/karel|rol=inwoner";
const API: &str = "/formulieren/api/v1";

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

fn namen(fout: &Value) -> Vec<String> {
    fout["invalidParams"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|p| p["name"].as_str().map(String::from))
                .collect()
        })
        .unwrap_or_default()
}

#[tokio::test]
async fn wmo_melding_via_formulier() {
    let app = app().await;

    // Definities: public, gegevensschema is the handeling's input, weergave in lab format.
    let (s, lijst) = call(&app, "GET", &format!("{API}/formulieren"), None, None).await;
    assert_eq!(s, StatusCode::OK, "{lijst}");
    let ids: Vec<&str> = lijst["results"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|f| f["canonicalUrl"].as_str())
        .collect();
    assert!(
        ids.iter().any(|u| u.ends_with("/formulieren/wmo-melding")),
        "{ids:?}"
    );
    let (s, def) = call(
        &app,
        "GET",
        &format!("{API}/formulieren/wmo-melding"),
        None,
        None,
    )
    .await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(def["versie"], "2026.1");
    assert_eq!(def["status"], "actief");
    assert!(def["gegevensschema"]["required"]
        .as_array()
        .unwrap()
        .contains(&json!("hulpvraag")));
    assert!(
        def["gegevensschema"]["properties"].get("namens").is_none(),
        "namens is niet voor inwoners"
    );
    assert_eq!(
        def["weergaven"][0]["stappen"][1]["tonenAls"]["gegeven"],
        "/leefgebieden"
    );
    let url = def["canonicalUrl"].as_str().unwrap().to_string();

    // Concept, then add answers step by step.
    let (s, inz) = call(
        &app,
        "POST",
        &format!("{API}/inzendingen"),
        Some(JAN),
        Some(json!({
            "formulier": { "canonicalUrl": url, "versie": "2026.1" },
            "antwoorden": { "hulpvraag": "Ik kom niet meer bij de supermarkt." }
        })),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{inz}");
    assert_eq!(inz["status"], "concept");
    let uuid = inz["uuid"].as_str().unwrap().to_string();
    let pad = format!("{API}/inzendingen/{uuid}");

    let (s, _) = call(&app, "GET", &pad, Some(KAREL), None).await;
    assert_eq!(s, StatusCode::NOT_FOUND, "een ander ziet mijn concept niet");
    let (s, _) = call(
        &app,
        "PATCH",
        &pad,
        Some(KAREL),
        Some(json!({ "antwoorden": { "hulpvraag": "x" } })),
    )
    .await;
    assert_eq!(
        s,
        StatusCode::NOT_FOUND,
        "een ander wijzigt mijn concept niet"
    );

    let (s, inz) = call(
        &app,
        "PATCH",
        &pad,
        Some(JAN),
        Some(json!({
            "antwoorden": { "leefgebieden": ["vervoer"], "woonsituatie": "alleen" }
        })),
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{inz}");
    assert_eq!(
        inz["antwoorden"]["hulpvraag"], "Ik kom niet meer bij de supermarkt.",
        "merge patch houdt eerdere antwoorden"
    );

    // Indienen without vervoer: if/then in the gegevensschema says it is required.
    let (s, f) = call(
        &app,
        "PATCH",
        &pad,
        Some(JAN),
        Some(json!({ "status": "ingediend" })),
    )
    .await;
    assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY, "{f}");
    assert!(namen(&f).iter().any(|n| n == "vervoer"), "{f}");
    let (_, inz) = call(&app, "GET", &pad, Some(JAN), None).await;
    assert_eq!(
        inz["status"], "concept",
        "afgewezen indienen laat het concept staan"
    );

    let (s, f) = call(
        &app,
        "PATCH",
        &pad,
        Some(JAN),
        Some(json!({
            "antwoorden": { "vervoer": { "afstand": 400 } }, "status": "ingediend"
        })),
    )
    .await;
    assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY, "{f}");
    assert!(namen(&f).iter().any(|n| n == "vervoer.hulpmiddel"), "{f}");

    let (s, inz) = call(&app, "PATCH", &pad, Some(JAN), Some(json!({
        "antwoorden": { "vervoer": { "hulpmiddel": "rollator", "afstand": 400 } }, "status": "ingediend"
    }))).await;
    assert_eq!(s, StatusCode::OK, "{inz}");
    assert_eq!(inz["status"], "ingediend");
    let zaak = inz["resultaat"]["urn"].as_str().unwrap().to_string();

    let (s, _) = call(
        &app,
        "PATCH",
        &pad,
        Some(JAN),
        Some(json!({ "antwoorden": { "hulpvraag": "y" } })),
    )
    .await;
    assert_eq!(s, StatusCode::CONFLICT, "ingediend is ingediend");

    // The module made the melding: the zaak exists, with the answers, and Jan has a plan-taak.
    let (s, m) = call(
        &app,
        "GET",
        &format!("/subjects/{}", urlencoding(&zaak)),
        Some(JAN),
        None,
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{m}");
    let tekst = m.to_string();
    assert!(
        tekst.contains("onderzoek") && tekst.contains("rollator"),
        "{tekst}"
    );

    let (_, mine) = call(
        &app,
        "GET",
        &format!("{API}/inzendingen?status=ingediend"),
        Some(JAN),
        None,
    )
    .await;
    assert_eq!(mine["count"], 1, "{mine}");
    let (_, theirs) = call(
        &app,
        "GET",
        &format!("{API}/inzendingen"),
        Some(KAREL),
        None,
    )
    .await;
    assert_eq!(theirs["count"], 0, "{theirs}");

    // Persoonlijk plan: a formulier with context, it closes the taak.
    let (s, f) = call(
        &app,
        "POST",
        &format!("{API}/inzendingen"),
        Some(JAN),
        Some(json!({
            "formulier": { "canonicalUrl": url.replace("wmo-melding", "wmo-persoonlijk-plan") },
            "antwoorden": { "plan": "Mijn buurman rijdt mee." }
        })),
    )
    .await;
    assert_eq!(s, StatusCode::BAD_REQUEST, "context is verplicht: {f}");
    assert!(namen(&f).contains(&"context.urn".to_string()));

    let (s, plan) = call(
        &app,
        "POST",
        &format!("{API}/inzendingen"),
        Some(JAN),
        Some(json!({
            "formulier": { "canonicalUrl": url.replace("wmo-melding", "wmo-persoonlijk-plan") },
            "context": { "urn": zaak }, "taak": "plan",
            "antwoorden": { "plan": "Mijn buurman rijdt mee." }, "status": "ingediend"
        })),
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{plan}");
    assert_eq!(plan["resultaat"]["urn"], zaak);
    let (_, taken) = call(
        &app,
        "POST",
        "/query",
        Some(JAN),
        Some(json!({ "type": "openevents.taak", "mine": true })),
    )
    .await;
    let t = taken.to_string();
    assert!(
        t.contains("\"plan\"") && !t.contains("\"open\""),
        "plan-taak is klaar: {t}"
    );
}

fn urlencoding(s: &str) -> String {
    s.replace(':', "%3A")
}
