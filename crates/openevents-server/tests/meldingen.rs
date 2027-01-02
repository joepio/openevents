//! What goes to Sentry, against a stand-in. One test: sending is set up once per process.

use std::sync::{Arc, Mutex};

use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::routing::{get, post};
use axum::Router;
use openevents_core::kv::MemoryStore;
use openevents_core::Register;
use openevents_server::auth::{AuthConfig, Tickets};
use openevents_server::meldingen::{bewaak, start, Config, Logfouten};
use openevents_server::{router, AppState};
use serde_json::{json, Value};
use tower::ServiceExt;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;

const MERVE: &str = "dev:https://id.example.nl/merve|rol=medewerker|team=wmo";

async fn stuur(app: &Router, pad: &str, token: Option<&str>, body: Value) -> StatusCode {
    let mut req = Request::builder()
        .method("POST")
        .uri(pad)
        .header("content-type", "application/json");
    if let Some(t) = token {
        req = req.header("authorization", format!("Bearer {t}"));
    }
    app.clone()
        .oneshot(req.body(Body::from(body.to_string())).unwrap())
        .await
        .unwrap()
        .status()
}

#[tokio::test]
async fn only_places_in_the_code_and_typed_feedback_leave() {
    let app = router(AppState {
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
        modules: None,
    });
    let context = json!({ "scherm": "werkplek/zaak", "browser": "Firefox", "systeem": "Linux" });
    let feedback = json!({ "tekst": "Fijn", "context": context });
    // Off without a DSN.
    assert_eq!(
        stuur(&app, "/feedback", Some(MERVE), feedback.clone()).await,
        404
    );

    let binnen: Arc<Mutex<Vec<String>>> = Arc::default();
    let b = binnen.clone();
    let sentry = Router::new().route(
        "/api/7/envelope/",
        post(move |body: String| async move { b.lock().unwrap().push(body) }),
    );
    let luister = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let dsn = format!("http://sleutel@{}/7", luister.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(luister, sentry).await.unwrap() });
    start(Config::new(&dsn, "test", "abc123").unwrap());
    tracing_subscriber::registry().with(Logfouten).init();

    // Feedback: needs a login, and takes nothing it does not know.
    assert_eq!(stuur(&app, "/feedback", None, feedback.clone()).await, 401);
    let met = |k: &str, v: Value| {
        let mut f = feedback.clone();
        f[k] = v;
        f
    };
    for fout in [
        met("tekst", json!(" ")),
        met("tekst", json!("BSN 111222333")),
        met("tekst", json!("x".repeat(2001))),
        met("email", json!("geen adres")),
        met("url", json!("/werkplek#zaak/1")),
        met("foutreferentie", json!("zaak-1")),
        met(
            "context",
            json!({ "scherm": "werkplek#zaak/1", "browser": "Firefox", "systeem": "Linux" }),
        ),
    ] {
        assert_eq!(
            stuur(&app, "/feedback", Some(MERVE), fout.clone()).await,
            422,
            "{fout}"
        );
    }
    assert_eq!(stuur(&app, "/feedback", Some(MERVE), feedback).await, 204);

    // An error in a screen: the frame of a stranger is left out, an odd function name too.
    let regel = |bestand: &str, functie: &str| json!({ "bestand": bestand, "functie": functie, "regel": 3, "kolom": 9 });
    let fout = json!({ "soort": "TypeError", "context": context,
        "stapel": [regel("/zaak/geheim", "x"), regel("/werkplek", "Jan Jansen 12"), regel("/ui", "init")] });
    assert_eq!(stuur(&app, "/fouten", Some(MERVE), fout.clone()).await, 202);
    // Again within ten minutes: accepted, not sent.
    assert_eq!(stuur(&app, "/fouten", Some(MERVE), fout).await, 202);
    let vreemd = json!({ "soort": "Geheim", "context": context, "stapel": [] });
    assert_eq!(stuur(&app, "/fouten", Some(MERVE), vreemd).await, 422);

    // The server itself: a log line, an answer in the 500 range, a panic.
    tracing::error!(target: "openevents_server::test", "zaak geheim-kenmerk");
    let stuk = Router::new()
        .route(
            "/zaken/{id}",
            get(|| async { (StatusCode::INTERNAL_SERVER_ERROR, "geheim-kenmerk") }),
        )
        .layer(axum::middleware::from_fn(bewaak));
    let r = Request::get("/zaken/geheim-kenmerk?q=geheim-kenmerk")
        .body(Body::empty())
        .unwrap();
    assert_eq!(stuk.oneshot(r).await.unwrap().status(), 500);
    let _ = std::thread::spawn(|| panic!("geheim-kenmerk")).join();

    for _ in 0..100 {
        if binnen.lock().unwrap().len() >= 5 {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }
    let binnen = binnen.lock().unwrap().clone();
    assert_eq!(binnen.len(), 5, "{binnen:#?}");
    for tekst in &binnen {
        for geheim in ["geheim", "merve", "Jansen"] {
            assert!(!tekst.contains(geheim), "{geheim} in {tekst}");
        }
    }
    let events: Vec<Value> = binnen
        .iter()
        .map(|t| serde_json::from_str(t.lines().nth(2).unwrap()).unwrap())
        .collect();
    assert_eq!(
        events[0]["message"]["formatted"],
        "Feedback (werkplek/zaak)"
    );
    assert_eq!(events[0]["contexts"]["feedback"]["message"], "Fijn");
    assert_eq!(events[0]["tags"]["soort"], "feedback");
    assert_eq!(events[0]["release"], "abc123");
    assert_eq!(events[0]["fingerprint"][1], events[0]["event_id"]);
    for e in &events {
        assert_eq!(e["sdk"]["settings"]["infer_ip"], "never");
        assert!(e.get("user").is_none());
    }
    let frames = &events[1]["exception"]["values"][0]["stacktrace"]["frames"];
    assert_eq!(frames.as_array().unwrap().len(), 2);
    assert_eq!(frames[1]["function"], "?");
    assert_eq!(events[2]["exception"]["values"][0]["type"], "log");
    assert_eq!(events[3]["message"]["formatted"], "GET /zaken/{id}: 500");
    assert_eq!(events[4]["exception"]["values"][0]["type"], "panic");
}
