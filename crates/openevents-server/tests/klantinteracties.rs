//! The Klantinteracties façade (docs/klantinteracties.md): the calls KISS makes, in
//! mode zelf and in mode ertussen (with a stand-in for Open Klant).

use std::collections::HashMap;
use std::sync::Arc;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::routing::{get, post};
use axum::{Json, Router};
use http_body_util::BodyExt;
use openevents_core::kv::MemoryStore;
use openevents_core::Register;
use openevents_server::auth::{parse_api_tokens, AuthConfig, Tickets};
use openevents_server::klantinteracties::Upstream;
use openevents_server::{router, AppState};
use serde_json::{json, Value};
use tower::ServiceExt;

const KISS: &str = "Token kiss-token";
const BASE: &str = "/klantinteracties/api/v1";

fn app(upstream: Option<Upstream>) -> Router {
    let register = Arc::new(Register::open(Arc::new(MemoryStore::new())).unwrap());
    let auth = AuthConfig {
        dev_auth: true,
        admins: vec!["urn:systeem:kiss".into()],
        api_tokens: Arc::new(parse_api_tokens(
            "kiss-token=urn:systeem:kiss|rol=kcc;other-token=urn:ander",
        )),
        ..Default::default()
    };
    router(AppState {
        register,
        auth,
        tickets: Arc::new(Tickets::default()),
        schemas: Arc::new(openevents_server::schemas::Schemas::new(None)),
        notificaties: vec![],
        klantinteracties: upstream.map(Arc::new),
        brp: None,
        dso: None,
        modules: None,
    })
}

async fn call(
    app: &Router,
    method: &str,
    uri: &str,
    auth: &str,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let req = Request::builder()
        .method(method)
        .uri(uri)
        .header("authorization", auth)
        .header("content-type", "application/json");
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

async fn install(app: &Router) {
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../examples/profiles/klantinteracties.json"
    );
    let p: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let (s, v) = call(
        app,
        "PUT",
        "/profiles/nl.vng.klantinteracties",
        KISS,
        Some(p),
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{v}");
}

#[tokio::test]
async fn kiss_flow_in_mode_zelf() {
    let app = app(None);
    install(&app).await;

    // Without the token: no entry.
    let (s, _) = call(
        &app,
        "GET",
        &format!("{BASE}/partijen"),
        "Token wrong",
        None,
    )
    .await;
    assert_eq!(s, StatusCode::UNAUTHORIZED);

    // Klant aanmaken met BSN, zoals KISS dat doet.
    let (s, partij) = call(
        &app,
        "POST",
        &format!("{BASE}/partijen"),
        KISS,
        Some(json!({
            "soortPartij": "persoon", "partijIdentificatie": { "contactnaam": null },
            "digitaleAdressen": [], "betrokkenen": [], "indicatieActief": true
        })),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{partij}");
    assert_eq!(
        partij["partijIdentificatie"]["contactnaam"]["achternaam"],
        json!("")
    );
    assert!(partij.get("_expand").is_none());
    let (s, _) = call(&app, "POST", &format!("{BASE}/partij-identificatoren"), KISS, Some(json!({
        "identificeerdePartij": { "uuid": partij["uuid"], "url": partij["url"] },
        "partijIdentificator": { "codeObjecttype": "natuurlijk_persoon", "codeSoortObjectId": "bsn",
                                 "objectId": "999993653", "codeRegister": "brp" }
    }))).await;
    assert_eq!(s, StatusCode::CREATED);
    let (_, found) = call(&app, "GET", &format!("{BASE}/partijen?soortPartij=persoon&partijIdentificator__codeSoortObjectId=bsn&partijIdentificator__objectId=999993653&expand=digitaleAdressen"), KISS, None).await;
    assert_eq!(found["count"], json!(1), "{found}");
    assert_eq!(
        found["results"][0]["partijIdentificatoren"][0]["partijIdentificator"]["objectId"],
        json!("999993653")
    );

    // Contactmoment, betrokkene, zaak, contactverzoek.
    let (_, actor) = call(&app, "POST", &format!("{BASE}/actoren"), KISS, Some(json!({
        "naam": "Vergunningen", "soortActor": "organisatorische_eenheid", "indicatieActief": true,
        "actoridentificator": { "objectId": "vergunningen", "codeObjecttype": "afd", "codeRegister": "obj", "codeSoortObjectId": "idf" }
    }))).await;
    let (_, kc) = call(&app, "POST", &format!("{BASE}/klantcontacten"), KISS, Some(json!({
        "kanaal": "telefoon", "onderwerp": "Vraag", "inhoud": "Belt over de aanvraag", "taal": "nld", "vertrouwelijk": false
    }))).await;
    assert!(
        kc["plaatsgevondenOp"].is_string(),
        "default plaatsgevondenOp: {kc}"
    );
    call(&app, "POST", &format!("{BASE}/betrokkenen"), KISS, Some(json!({
        "wasPartij": { "uuid": partij["uuid"] }, "hadKlantcontact": { "uuid": kc["uuid"] }, "rol": "klant",
        "initiator": true, "contactnaam": { "voornaam": "Jan", "achternaam": "Test" }
    }))).await;
    call(&app, "POST", &format!("{BASE}/onderwerpobjecten"), KISS, Some(json!({
        "klantcontact": { "uuid": kc["uuid"] }, "wasKlantcontact": null,
        "onderwerpobjectidentificator": { "objectId": "zaak-1", "codeObjecttype": "zgw-Zaak", "codeRegister": "openzaak", "codeSoortObjectId": "uuid" }
    }))).await;
    // KISS sends an empty nummer; the register numbers it, every time.
    for _ in 0..2 {
        let (s, taak) = call(&app, "POST", &format!("{BASE}/internetaken"), KISS, Some(json!({
            "nummer": "", "gevraagdeHandeling": "Contact opnemen met betrokkene",
            "aanleidinggevendKlantcontact": { "uuid": kc["uuid"] },
            "toegewezenAanActoren": [ { "uuid": actor["uuid"] } ], "toelichting": "Terugbellen", "status": "te_verwerken"
        }))).await;
        assert_eq!(s, StatusCode::CREATED, "{taak}");
        assert!(!taak["nummer"].as_str().unwrap().is_empty());
        assert_eq!(taak["toegewezenAanActor"]["uuid"], actor["uuid"]);
    }

    // Klantbeeld: klantcontacten van de partij, met wat KISS erbij vraagt.
    let url = partij["url"]
        .as_str()
        .unwrap()
        .replace(':', "%3A")
        .replace('/', "%2F");
    let (_, list) = call(&app, "GET", &format!("{BASE}/klantcontacten?hadBetrokkene__wasPartij__url={url}&expand=leiddeTotInterneTaken,gingOverOnderwerpobjecten,hadBetrokkenen"), KISS, None).await;
    assert_eq!(list["count"], json!(1), "{list}");
    let k = &list["results"][0];
    assert_eq!(
        k["_expand"]["leiddeTotInterneTaken"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    assert_eq!(
        k["_expand"]["hadBetrokkenen"][0]["volledigeNaam"],
        json!("Jan Test")
    );
    assert_eq!(
        k["_expand"]["gingOverOnderwerpobjecten"][0]["onderwerpobjectidentificator"]["objectId"],
        json!("zaak-1")
    );
    let (_, bij_zaak) = call(
        &app,
        "GET",
        &format!(
            "{BASE}/klantcontacten?onderwerpobject__onderwerpobjectidentificatorObjectId=zaak-1"
        ),
        KISS,
        None,
    )
    .await;
    assert_eq!(bij_zaak["count"], json!(1));

    // Everything is an event: a KCC'er's work shows up in the stream.
    let (_, evs) = call(&app, "GET", "/events?format=json", KISS, None).await;
    let types: Vec<&str> = evs
        .as_array()
        .or(evs["events"].as_array())
        .unwrap()
        .iter()
        .filter_map(|e| e["type"].as_str())
        .collect();
    assert!(
        types.contains(&"nl.vng.klantinteracties.internetaak.aangemaakt"),
        "{types:?}"
    );
}

#[tokio::test]
async fn mode_ertussen_passes_on_and_records() {
    // A stand-in for Open Klant: one partij, created and listed.
    let partij = json!({ "uuid": "11111111-1111-1111-1111-111111111111",
        "url": "http://openklant/klantinteracties/api/v1/partijen/11111111-1111-1111-1111-111111111111",
        "soortPartij": "persoon", "nummer": null, "digitaleAdressen": [], "betrokkenen": [],
        "partijIdentificatoren": [ { "uuid": "22222222-2222-2222-2222-222222222222",
            "url": "http://openklant/klantinteracties/api/v1/partij-identificatoren/22222222-2222-2222-2222-222222222222",
            "identificeerdePartij": { "uuid": "11111111-1111-1111-1111-111111111111", "url": "x" },
            "partijIdentificator": { "codeSoortObjectId": "bsn", "objectId": "999993653" } } ],
        "partijIdentificatie": { "contactnaam": { "voornaam": "Jan" } } });
    let p1 = partij.clone();
    let p2 = partij.clone();
    let seen = Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
    let seen2 = seen.clone();
    let ok = Router::new()
        .route("/klantinteracties/api/v1/partijen", post(move |h: axum::http::HeaderMap| {
            let p = p1.clone();
            let seen = seen2.clone();
            async move {
                seen.lock().unwrap().push(h["authorization"].to_str().unwrap().to_string());
                (StatusCode::CREATED, Json(p))
            }
        }).get(move |q: axum::extract::Query<HashMap<String, String>>| {
            let p = p2.clone();
            async move { Json(json!({ "count": 1, "next": null, "previous": null, "results": [p], "q": q.0 })) }
        }))
        .route("/klantinteracties/api/v1/klantcontacten", get(|| async {
            (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "detail": "Internal Server Error" })))
        }));
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, ok).await.unwrap() });

    let app = app(Some(Upstream {
        base: format!("http://{addr}/klantinteracties/api/v1"),
        token: "ok-secret".into(),
        trusted_actors: vec!["urn:systeem:kiss".into()],
        client: reqwest::Client::new(),
    }));
    install(&app).await;

    for caller in ["Token other-token", "Bearer dev:urn:systeem:kiss"] {
        for (method, path) in [
            ("GET", "partijen"),
            ("GET", "partijen/11111111-1111-1111-1111-111111111111"),
            ("POST", "partijen"),
            ("PATCH", "partijen/11111111-1111-1111-1111-111111111111"),
        ] {
            let (s, _) = call(&app, method, &format!("{BASE}/{path}"), caller, None).await;
            assert_eq!(s, StatusCode::FORBIDDEN);
        }
    }

    // Passed on with Open Klant's own token; the answer is Open Klant's.
    let (s, v) = call(
        &app,
        "POST",
        &format!("{BASE}/partijen"),
        KISS,
        Some(json!({ "soortPartij": "persoon" })),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED);
    assert_eq!(v["url"], partij["url"]);
    assert_eq!(seen.lock().unwrap()[0], "Token ok-secret");
    let (_, v) = call(
        &app,
        "GET",
        &format!("{BASE}/partijen?soortPartij=persoon"),
        KISS,
        None,
    )
    .await;
    assert_eq!(
        v["q"]["soortPartij"],
        json!("persoon"),
        "query string passed on"
    );
    // Errors too, unchanged.
    let (s, _) = call(&app, "GET", &format!("{BASE}/klantcontacten"), KISS, None).await;
    assert_eq!(s, StatusCode::INTERNAL_SERVER_ERROR);

    // Recorded once (a second identical sight adds no event), with its identificator.
    let (_, evs) = call(&app, "GET", "/events?format=json", KISS, None).await;
    let evs = evs.as_array().or(evs["events"].as_array()).unwrap().clone();
    let types: Vec<&str> = evs.iter().filter_map(|e| e["type"].as_str()).collect();
    assert_eq!(
        types
            .iter()
            .filter(|t| **t == "nl.vng.klantinteracties.partij.aangemaakt")
            .count(),
        1,
        "{types:?}"
    );
    assert!(types.contains(&"nl.vng.klantinteracties.partij-identificator.aangemaakt"));
    let (_, rep) = call(
        &app,
        "GET",
        "/subjects/urn%3Auuid%3A11111111-1111-1111-1111-111111111111",
        KISS,
        None,
    )
    .await;
    assert_eq!(rep["soortPartij"], json!("persoon"), "{rep}");
    assert!(
        rep.get("partijIdentificatoren").is_none(),
        "lists in the other direction are not stored"
    );
}
