//! What hangs under a zaak (berichten, notities, documenten, taken, betalingen) is as
//! visible as the zaak itself, over every way to read it: directly, `/query`, `/zoeken`,
//! `/related`, `/audit`, the event log and the file of a document.

use std::sync::Arc;
use std::time::Duration;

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

const MO: &str = "dev:https://id.example.nl/mo|rol=inwoner";
const NOOR: &str = "dev:https://id.example.nl/noor|rol=medewerker|team=schuldhulp";
const ANDER: &str = "dev:https://id.example.nl/ahmed|rol=medewerker|team=buitenruimte";
const KCC: &str = "dev:https://id.example.nl/kim|rol=kcc";
const ZAAK: &str = "urn:sh:1";

fn root(p: &str) -> String {
    format!("{}/../../{p}", env!("CARGO_MANIFEST_DIR"))
}

fn state() -> AppState {
    let wasm = std::fs::read(root("modules/js-runner.wasm"))
        .expect("build modules/js-runner first: modules/js-runner/build.sh");
    let mut host = ModuleHost::new(&wasm).unwrap();
    host.load_dir(std::path::Path::new(&root("examples/modules")))
        .unwrap();
    AppState {
        register: Arc::new(Register::open(Arc::new(MemoryStore::new())).unwrap()),
        auth: AuthConfig {
            dev_auth: true,
            admins: vec!["urn:admin".into()],
            ..Default::default()
        },
        tickets: Arc::new(Tickets::default()),
        schemas: Arc::new(openevents_server::schemas::Schemas::new(None)),
        notificaties: vec![],
        klantinteracties: None,
        brp: None,
        dso: None,
        modules: Some(Arc::new(host)),
    }
}

async fn call(
    app: &Router,
    method: &str,
    uri: &str,
    token: &str,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let req = Request::builder()
        .method(method)
        .uri(uri)
        .header("authorization", format!("Bearer {token}"))
        .header("content-type", "application/json")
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

fn enc(s: &str) -> String {
    s.replace(':', "%3A").replace('/', "%2F")
}

async fn doe(app: &Router, token: &str, soort: &str, subject: &str, data: Value) -> StatusCode {
    let ev = json!({ "specversion": "1.0", "id": format!("{soort} {subject}"), "source": "urn:test",
        "type": soort, "subject": subject, "data": data });
    let (s, v) = call(app, "POST", "/events", token, Some(ev)).await;
    assert!(!s.is_server_error(), "{v}");
    s
}

/// The resources of this type that this person finds.
async fn vind(app: &Router, token: &str, soort: &str) -> Vec<Value> {
    let (s, v) = call(app, "POST", "/query", token, Some(json!({ "type": soort }))).await;
    assert_eq!(s, StatusCode::OK, "{v}");
    v["results"].as_array().unwrap().clone()
}

/// A zaak of schuldhulp with a bericht, a taak, a notitie and a document with a file.
async fn dossier() -> (Router, String) {
    static MAP: std::sync::OnceLock<tempfile::TempDir> = std::sync::OnceLock::new();
    let map = MAP.get_or_init(|| {
        let map = tempfile::tempdir().unwrap();
        std::env::set_var("OPENEVENTS_DATA", map.path());
        map
    });
    assert!(map.path().is_dir());
    let state = state();
    openevents_server::modules::install(&state).await;
    tokio::spawn(openevents_server::modules::run_reactions(state.clone()));
    let app = router(state);
    let s = doe(
        &app,
        MO,
        "nl.vng.schuldhulp.traject.aangemeld",
        ZAAK,
        json!({}),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED);
    for _ in 0..100 {
        if !vind(&app, NOOR, "openevents.bericht").await.is_empty() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    let (s, v) = call(
        &app,
        "POST",
        "/bestanden/upload-sessie",
        NOOR,
        Some(
            json!({ "bestandsnaam": "loonstrook.pdf", "bestandsomvang": 10,
            "contentType": "application/pdf", "zaak": ZAAK }),
        ),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{v}");
    let url = format!("/bestanden/{}", v["fileId"].as_str().unwrap());
    let s = doe(
        &app,
        NOOR,
        "openevents.notitie.geplaatst",
        "urn:sh:1/notitie/1",
        json!({ "zaak": ZAAK, "tekst": "Kwetsbaar gezin, bel na vieren." }),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED);
    let s = doe(
        &app,
        NOOR,
        "openevents.document.toegevoegd",
        "urn:sh:1/document/1",
        json!({ "zaak": ZAAK, "titel": "Loonstrook", "url": url }),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED);
    (app, url)
}

#[tokio::test]
async fn het_eigen_team_ziet_alles() {
    let (app, url) = dossier().await;
    for soort in ["bericht", "taak", "notitie", "document"] {
        let l = vind(&app, NOOR, &format!("openevents.{soort}")).await;
        assert!(!l.is_empty(), "{soort}");
    }
    assert!(vind(&app, NOOR, "openevents.bericht").await[0]["tekst"].is_string());
    let (_, v) = call(
        &app,
        "POST",
        "/zoeken",
        NOOR,
        Some(json!({ "tekst": "kwetsbaar" })),
    )
    .await;
    assert_eq!(v["results"].as_array().unwrap().len(), 1, "{v}");
    assert_eq!(call(&app, "GET", &url, NOOR, None).await.0, StatusCode::OK);
}

#[tokio::test]
async fn een_ander_team_ziet_niets_langs_geen_enkele_weg() {
    let (app, url) = dossier().await;
    for soort in ["bericht", "taak", "notitie", "document", "wekker"] {
        let l = vind(&app, ANDER, &format!("openevents.{soort}")).await;
        assert!(l.is_empty(), "{soort}: {l:?}");
    }
    let bericht = vind(&app, NOOR, "openevents.bericht").await[0]["_meta"]["subject"]
        .as_str()
        .unwrap()
        .to_string();
    for id in [ZAAK, &bericht, "urn:sh:1/notitie/1", "urn:sh:1/document/1"] {
        for pad in ["", "/events", "/related", "/audit"] {
            let (s, v) = call(
                &app,
                "GET",
                &format!("/subjects/{}{pad}", enc(id)),
                ANDER,
                None,
            )
            .await;
            assert_eq!(s, StatusCode::NOT_FOUND, "{id}{pad}: {v}");
        }
    }
    let (_, v) = call(&app, "GET", "/events?limit=100&format=json", ANDER, None).await;
    assert_eq!(v["events"], json!([]), "the log");
    for tekst in ["kwetsbaar", "loonstrook", "schuldhulp"] {
        let (_, v) = call(
            &app,
            "POST",
            "/zoeken",
            ANDER,
            Some(json!({ "tekst": tekst })),
        )
        .await;
        assert_eq!(v["results"], json!([]), "{tekst}");
    }
    assert_eq!(
        call(&app, "GET", &url, ANDER, None).await.0,
        StatusCode::NOT_FOUND
    );
    // Nor can they write under it, or find out that way that it exists.
    for zaak in [ZAAK, "urn:sh:bestaat-niet"] {
        let s = doe(
            &app,
            ANDER,
            "openevents.notitie.geplaatst",
            &format!("{zaak}/notitie/ander"),
            json!({ "zaak": zaak, "tekst": "hallo" }),
        )
        .await;
        assert_eq!(s, StatusCode::FORBIDDEN, "{zaak}");
    }
    // The rule is for profiles; a client cannot ask it.
    let (s, _) = call(
        &app,
        "POST",
        "/query",
        ANDER,
        Some(json!({ "type": "openevents.bericht", "filter": "readable(zaak)" })),
    )
    .await;
    assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn het_kcc_ziet_dat_er_een_bericht_is_maar_niet_wat_erin_staat() {
    let (app, url) = dossier().await;
    let berichten = vind(&app, KCC, "openevents.bericht").await;
    assert!(!berichten.is_empty());
    for b in &berichten {
        assert!(b["soort"].is_string() && b["verstuurd"].is_string(), "{b}");
        assert!(b["tekst"].is_null() && b["onderwerp"].is_null(), "{b}");
    }
    let (s, v) = call(
        &app,
        "POST",
        "/query",
        KCC,
        Some(json!({ "type": "openevents.bericht", "filter": "onderwerp LIKE '%'" })),
    )
    .await;
    assert!(s != StatusCode::OK || v["results"] == json!([]), "{v}");
    for t in vind(&app, KCC, "openevents.taak").await {
        assert!(t["toelichting"].is_null(), "{t}");
    }
    assert!(vind(&app, KCC, "openevents.notitie").await.is_empty());
    assert!(vind(&app, KCC, "openevents.document").await.is_empty());
    assert_eq!(
        call(&app, "GET", &url, KCC, None).await.0,
        StatusCode::NOT_FOUND
    );
    // A note of their own they can leave, and read back.
    let s = doe(
        &app,
        KCC,
        "openevents.notitie.geplaatst",
        "urn:sh:1/notitie/kcc",
        json!({ "zaak": ZAAK, "tekst": "Belde over de afspraak." }),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED);
    assert_eq!(vind(&app, KCC, "openevents.notitie").await.len(), 1);
    assert_eq!(vind(&app, NOOR, "openevents.notitie").await.len(), 2);
}

#[tokio::test]
async fn de_inwoner_ziet_de_eigen_berichten_en_niets_interns() {
    let (app, _) = dossier().await;
    let berichten = vind(&app, MO, "openevents.bericht").await;
    assert!(!berichten.is_empty() && berichten.iter().all(|b| b["tekst"].is_string()));
    assert!(vind(&app, MO, "openevents.notitie").await.is_empty());
    assert!(vind(&app, MO, "openevents.document").await.is_empty());
    let ander = "dev:https://id.example.nl/tess|rol=inwoner";
    assert!(vind(&app, ander, "openevents.bericht").await.is_empty());
}
