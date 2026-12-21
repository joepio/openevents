//! Raadplegen van de BRP bij een zaak, against the fictional BRP over real HTTP: who may
//! ask, what is asked, what comes back, and what is left behind in the register.

use std::sync::{Arc, Mutex};

use axum::body::{Body, Bytes};
use axum::extract::Request as Req;
use axum::http::{Request, StatusCode};
use axum::middleware::{from_fn, Next};
use axum::{routing::post, Router};
use http_body_util::BodyExt;
use openevents_brp_proef::{router as brp_router, veld_bestaat, AUTORISATIE, PAD, SLEUTEL};
use openevents_core::kv::MemoryStore;
use openevents_core::Register;
use openevents_modules::ModuleHost;
use openevents_server::auth::{AuthConfig, Tickets};
use openevents_server::brp::Brp;
use openevents_server::{router, AppState};
use serde_json::{json, Value};
use tower::ServiceExt;

const ADMIN: &str = "dev:urn:admin";
const BRAM: &str = "dev:https://id.example.nl/bram|rol=medewerker|team=bezwaar";
const SARA: &str = "dev:https://id.example.nl/sara|rol=medewerker|team=wmo";
const FG: &str = "dev:https://id.example.nl/fg|rol=fg";
const ZAAK: &str = "urn:uuid:bezwaar-1";
const ONTVANGERS: [(&str, &str); 6] = [
    ("jan", "000000012"),
    ("els", "000000024"),
    ("karel", "000000036"),
    ("ria", "000000048"),
    ("noor", "000000061"),
    ("tom", "000000073"),
];

fn root(p: &str) -> String {
    format!("{}/../../{p}", env!("CARGO_MANIFEST_DIR"))
}
fn lees(p: &str) -> Value {
    serde_json::from_slice(&std::fs::read(root(p)).unwrap()).unwrap()
}
fn doelen() -> Value {
    lees("examples/purposes/brp/doelen.json")
}
fn aansluiting() -> Value {
    lees("examples/purposes/brp/aansluiting.json")
}
fn identiteiten() -> Value {
    lees("examples/purposes/brp/identiteiten.json")
}
async fn serve(app: Router) -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    url
}
type Gezien = Arc<Mutex<Vec<Value>>>;
/// The fictional BRP, and every question it got.
async fn brp_dienst() -> (String, Gezien) {
    let gezien = Gezien::default();
    let kopie = gezien.clone();
    let app = brp_router(SLEUTEL, AUTORISATIE).layer(from_fn(move |r: Req, next: Next| {
        let gezien = kopie.clone();
        async move {
            let (delen, body) = r.into_parts();
            let bytes = body.collect().await.unwrap().to_bytes();
            gezien
                .lock()
                .unwrap()
                .push(serde_json::from_slice(&bytes).unwrap_or_default());
            next.run(Req::from_parts(delen, Body::from(bytes))).await
        }
    }));
    (serve(app).await, gezien)
}
fn koppel(url: &str, sleutel: &str) -> Brp {
    let basis = format!("{url}{}", PAD.trim_end_matches("/personen"));
    Brp::new(&basis, sleutel, doelen(), aansluiting(), identiteiten()).unwrap()
}
/// The server with the demo profiles, and one bezwaar by `wie`.
async fn app(brp: Option<Brp>, wie: &str) -> Router {
    let wasm = std::fs::read(root("modules/js-runner.wasm"))
        .expect("build modules/js-runner first: modules/js-runner/build.sh");
    let mut host = ModuleHost::new(&wasm).unwrap();
    host.load_dir(std::path::Path::new(&root("examples/modules")))
        .unwrap();
    let state = AppState {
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
        brp: brp.map(Arc::new),
        dso: None,
        modules: Some(Arc::new(host)),
    };
    openevents_server::modules::install(&state).await;
    let app = router(state);
    let (s, v) = event(&app, &inwoner(wie), ZAAK, "nl.vng.bezwaar.bezwaar.ingediend",
        json!({ "besluit": "VG-1", "datumBesluit": chrono::Utc::now().date_naive().to_string(), "gronden": "Te hoog." })).await;
    assert!(s.is_success(), "{v}");
    app
}
fn inwoner(wie: &str) -> String {
    format!("dev:https://id.example.nl/{wie}|rol=inwoner")
}
async fn event(
    app: &Router,
    wie: &str,
    zaak: &str,
    soort: &str,
    data: Value,
) -> (StatusCode, Value) {
    let e = json!({ "specversion": "1.0", "id": uuid::Uuid::now_v7().to_string(), "source": "urn:test",
        "type": soort, "subject": zaak, "data": data });
    call(app, "POST", "/events", wie, Some(e)).await
}
async fn call(
    app: &Router,
    method: &str,
    uri: &str,
    wie: &str,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let (s, _, b) = ruw(app, method, uri, wie, body).await;
    (s, serde_json::from_slice(&b).unwrap_or(Value::Null))
}
async fn ruw(
    app: &Router,
    method: &str,
    uri: &str,
    wie: &str,
    body: Option<Value>,
) -> (StatusCode, axum::http::HeaderMap, Bytes) {
    let req = Request::builder()
        .method(method)
        .uri(uri)
        .header("authorization", format!("Bearer {wie}"))
        .header("content-type", "application/json")
        .body(
            body.map(|b| Body::from(b.to_string()))
                .unwrap_or_else(Body::empty),
        )
        .unwrap();
    let r = app.clone().oneshot(req).await.unwrap();
    let (s, h) = (r.status(), r.headers().clone());
    (s, h, r.into_body().collect().await.unwrap().to_bytes())
}
async fn vraag(app: &Router, wie: &str, zaak: &str) -> (StatusCode, Value) {
    call(app, "POST", &format!("/werkplek/brp/{zaak}"), wie, None).await
}
async fn logboek(app: &Router, wie: &str) -> Vec<Value> {
    let (s, v) = call(
        app,
        "POST",
        "/query",
        wie,
        Some(json!({ "type": "openevents.raadpleging" })),
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{v}");
    v["results"].as_array().unwrap().clone()
}

#[tokio::test]
async fn behandelaar_krijgt_alleen_de_velden_van_het_doel() {
    let (url, gezien) = brp_dienst().await;
    let app = app(Some(koppel(&url, SLEUTEL)), "jan").await;
    // A caller who sends fields or a person does not widen anything.
    let extra = json!({ "fields": ["leeftijd"], "burgerservicenummer": "000000024" });
    let (s, h, b) = ruw(
        &app,
        "POST",
        &format!("/werkplek/brp/{ZAAK}"),
        BRAM,
        Some(extra),
    )
    .await;
    let v: Value = serde_json::from_slice(&b).unwrap();
    assert_eq!(s, StatusCode::OK, "{v}");
    assert_eq!(h["cache-control"], "no-store");
    assert_eq!(
        v["ontvanger"],
        json!({ "naam": "J. Jansen", "aanhef": "Geachte heer Jansen", "adres": "Kerkstraat 1\n1234 AB DEMODAM" })
    );
    assert_eq!(v["signalen"], json!([]));
    assert_eq!(
        v["persoon"].as_object().unwrap().keys().collect::<Vec<_>>(),
        ["adressering"]
    );
    assert!(
        !String::from_utf8_lossy(&b).contains("000000012"),
        "BSN in antwoord"
    );
    let vragen = gezien.lock().unwrap().clone();
    assert_eq!(vragen.len(), 1);
    assert_eq!(vragen[0]["burgerservicenummer"], json!(["000000012"]));
    assert_eq!(
        vragen[0]["fields"],
        doelen()["purposes"][0]["access"]["nl.vng.bezwaar.bezwaar"]["brp"]["fields"]
    );
}

#[tokio::test]
async fn een_ander_soort_zaak_heeft_een_ander_doel_en_andere_velden() {
    let (url, gezien) = brp_dienst().await;
    let app = app(Some(koppel(&url, SLEUTEL)), "jan").await;
    let wmo = "urn:uuid:wmo-1";
    let (s, v) = event(
        &app,
        &inwoner("karel"),
        wmo,
        "nl.vng.wmo.melding.gedaan",
        json!({ "hulpvraag": "Ik kan de trap niet meer op.", "leefgebieden": ["woning"], "voorWie": "mezelf", "woonsituatie": "alleen", "contact": { "emailadres": "karel@example.nl" } }),
    )
    .await;
    assert!(s.is_success(), "{v}");
    let (s, v) = vraag(&app, SARA, wmo).await;
    assert_eq!(s, StatusCode::OK, "{v}");
    assert_eq!(v["persoon"]["leeftijd"], 81);
    assert!(v["persoon"]["adressering"].get("aanhef").is_none(), "{v}");
    assert_eq!(v["signalen"][0]["code"], "in-onderzoek");
    // Bram has a purpose for a bezwaar, not for this.
    assert!(vraag(&app, BRAM, wmo).await.0.is_client_error());
    assert_eq!(gezien.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn zonder_doel_geen_vraag_en_geen_spoor() {
    let (url, gezien) = brp_dienst().await;
    let app = app(Some(koppel(&url, SLEUTEL)), "jan").await;
    for (wie, verwacht) in [
        (SARA.to_string(), 403..=404),
        (inwoner("karel"), 403..=404),
        (inwoner("jan"), 403..=403),
        // An administrator sees the case, but managing is not a purpose.
        (ADMIN.to_string(), 403..=403),
        (
            "dev:https://id.example.nl/kim|rol=kcc|team=bezwaar".into(),
            403..=404,
        ),
    ] {
        let (s, v) = vraag(&app, &wie, ZAAK).await;
        assert!(verwacht.contains(&s.as_u16()), "{wie}: {s} {v}");
        assert!(v.get("persoon").is_none());
    }
    assert!(vraag(&app, BRAM, "urn:uuid:bestaat-niet")
        .await
        .0
        .is_client_error());
    let zonder = Request::post(format!("/werkplek/brp/{ZAAK}"))
        .body(Body::empty())
        .unwrap();
    assert_eq!(
        app.clone().oneshot(zonder).await.unwrap().status(),
        StatusCode::UNAUTHORIZED
    );
    assert!(gezien.lock().unwrap().is_empty());
    assert!(logboek(&app, ADMIN).await.is_empty());
}

#[tokio::test]
async fn elke_raadpleging_staat_in_het_logboek_zonder_inhoud() {
    let (url, _) = brp_dienst().await;
    let app = app(Some(koppel(&url, SLEUTEL)), "jan").await;
    vraag(&app, BRAM, ZAAK).await;
    vraag(&app, BRAM, ZAAK).await;
    let regels = logboek(&app, FG).await;
    assert_eq!(regels.len(), 2);
    let r = &regels[0];
    assert_eq!(r["medewerker"], "https://id.example.nl/bram");
    assert_eq!(r["betrokkene"], "https://id.example.nl/jan");
    assert_eq!(r["zaak"], ZAAK);
    assert_eq!(r["werkstap"], "bezwaar-aanschrijven");
    assert_eq!(r["doelversie"], "0.1.0");
    assert_eq!(r["uitkomst"], "geleverd");
    assert!(r["velden"]
        .as_array()
        .unwrap()
        .contains(&json!("adressering.aanhef")));

    // Nothing from the BRP and no BSN anywhere in the register, events included.
    let (s, _, alles) = ruw(&app, "GET", "/events?limit=1000", ADMIN, None).await;
    assert_eq!(s, StatusCode::OK);
    let alles = String::from_utf8_lossy(&alles).to_string() + &json!(regels).to_string();
    assert!(
        alles.contains("openevents.raadpleging"),
        "events niet gelezen"
    );
    for geheim in ["000000012", "Kerkstraat", "Geachte", "J. Jansen"] {
        assert!(!alles.contains(geheim), "{geheim} staat in het register");
    }

    // Jan sees that it happened and why, not which employee did it. Karel sees nothing.
    let van_jan = logboek(&app, &inwoner("jan")).await;
    assert_eq!(van_jan.len(), 2);
    assert_eq!(
        van_jan[0]["doeltitel"],
        "De indiener van een bezwaar aanschrijven"
    );
    for verborgen in ["medewerker", "werkstap", "verwerking"] {
        assert!(van_jan[0].get(verborgen).is_none(), "{verborgen}");
    }
    assert!(logboek(&app, &inwoner("karel")).await.is_empty());
    assert!(logboek(&app, SARA).await.is_empty());
}

#[tokio::test]
async fn niemand_schrijft_zelf_in_het_logboek() {
    let (url, _) = brp_dienst().await;
    let app = app(Some(koppel(&url, SLEUTEL)), "jan").await;
    vraag(&app, BRAM, ZAAK).await;
    let id = logboek(&app, FG).await[0]["_meta"]["subject"]
        .as_str()
        .unwrap()
        .to_string();
    for wie in [BRAM, FG] {
        let (s, _) = event(&app, wie, &id, "openevents.raadpleging.afgerond",
            json!({ "commits": [{ "resourceId": id, "type": "openevents.raadpleging", "patch": { "uitkomst": "mislukt" } }] })).await;
        assert!(s.is_client_error(), "{wie}: {s}");
    }
    assert_eq!(logboek(&app, FG).await[0]["uitkomst"], "geleverd");
}

#[tokio::test]
async fn signalen_bij_bijzondere_situaties() {
    for (wie, code, blokkeert) in [
        ("els", "geheimhouding", false),
        ("karel", "in-onderzoek", false),
        ("ria", "overleden", true),
        ("noor", "geemigreerd", false),
        ("tom", "niet-op-adres", true),
    ] {
        let (url, _) = brp_dienst().await;
        let app = app(Some(koppel(&url, SLEUTEL)), wie).await;
        let (s, v) = vraag(&app, BRAM, ZAAK).await;
        assert_eq!(s, StatusCode::OK, "{wie}: {v}");
        assert_eq!(v["signalen"].as_array().unwrap().len(), 1, "{wie}: {v}");
        assert_eq!(v["signalen"][0]["code"], code);
        assert_eq!(v["signalen"][0]["blokkeert"], blokkeert, "{wie}");
        if wie == "noor" {
            assert!(v["ontvanger"]["adres"]
                .as_str()
                .unwrap()
                .ends_with("\nDuitsland"));
        }
    }
}

#[tokio::test]
async fn storingen_geven_geen_gegevens_en_staan_wel_in_het_logboek() {
    let vreemd = |antwoord: &'static str| {
        Router::new().route(
            PAD,
            post(move || async move { ([("content-type", "application/json")], antwoord) }),
        )
    };
    let (goed, _) = brp_dienst().await;
    for (brp, status, uitkomst) in [
        (koppel(&goed, "verkeerde-sleutel"), 502, "mislukt"),
        (koppel("http://127.0.0.1:9", SLEUTEL), 502, "mislukt"),
        (
            koppel(&serve(vreemd("<html>")).await, SLEUTEL),
            502,
            "mislukt",
        ),
        (
            koppel(&serve(vreemd(r#"{"personen":[{},{}]}"#)).await, SLEUTEL),
            502,
            "mislukt",
        ),
        (
            koppel(&serve(vreemd(r#"{"personen":[]}"#)).await, SLEUTEL),
            404,
            "niet-gevonden",
        ),
    ] {
        let app = app(Some(brp), "jan").await;
        let (s, v) = vraag(&app, BRAM, ZAAK).await;
        assert_eq!(s.as_u16(), status, "{v}");
        assert!(
            !v.to_string().contains("000000012") && !v.to_string().contains("sleutel"),
            "{v}"
        );
        assert_eq!(logboek(&app, FG).await[0]["uitkomst"], uitkomst);
    }
}

#[tokio::test]
async fn te_veel_uit_de_brp_bereikt_het_scherm_niet() {
    let te_veel = r#"{"personen":[{"burgerservicenummer":"000000012","leeftijd":46,"geheimhoudingPersoonsgegevens":true,
        "adressering":{"adresregel1":"Kerkstraat 1","indicatieVastgesteldVerblijftNietOpAdres":true},"partners":[{"naam":{}}]}]}"#;
    let url = serve(Router::new().route(PAD, post(move || async move { te_veel }))).await;
    let app = app(Some(koppel(&url, SLEUTEL)), "jan").await;
    let (s, v) = vraag(&app, BRAM, ZAAK).await;
    assert_eq!(s, StatusCode::OK, "{v}");
    assert_eq!(
        v["persoon"],
        json!({ "geheimhoudingPersoonsgegevens": true,
        "adressering": { "adresregel1": "Kerkstraat 1", "indicatieVastgesteldVerblijftNietOpAdres": true } })
    );
}

#[tokio::test]
async fn niet_aangesloten_of_onbekende_persoon() {
    let a = app(None, "jan").await;
    assert_eq!(vraag(&a, BRAM, ZAAK).await.0, StatusCode::NOT_FOUND);
    let (_, config) = call(&a, "GET", "/ui/config", BRAM, None).await;
    assert_eq!(config["brp"], json!([]), "{config}");
    let (url, gezien) = brp_dienst().await;
    let b = app(Some(koppel(&url, SLEUTEL)), "onbekend").await;
    assert_eq!(
        vraag(&b, BRAM, ZAAK).await.0,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    assert!(gezien.lock().unwrap().is_empty());
    assert!(logboek(&b, ADMIN).await.is_empty());
}

/// A purpose that cannot be right stops the start, instead of the first caseworker.
#[test]
fn onduidelijke_doelen_worden_geweigerd() {
    let maak = |d: Value, a: Value| Brp::new("http://x", "", d, a, identiteiten()).err();
    assert_eq!(maak(doelen(), aansluiting()), None);
    let mut a = aansluiting();
    a["bindings"][0]["version"] = json!("9.9.9");
    assert!(maak(doelen(), a).unwrap().contains("onbekend doel"));
    let mut a = aansluiting();
    let dubbel = a["bindings"][0].clone();
    a["bindings"].as_array_mut().unwrap().push(dubbel);
    assert!(maak(doelen(), a).unwrap().contains("twee doelen"));
    let mut d = doelen();
    d["purposes"][0]["actor"] = json!("actor('rol') =");
    assert!(maak(d, aansluiting()).is_some());
    let mut d = doelen();
    d["purposes"][0]["access"]["nl.vng.bezwaar.bezwaar"]["brp"]["fields"] = json!([]);
    assert!(maak(d, aansluiting()).unwrap().contains("geen velden"));
}

/// The fields in the purposes exist in BRP API 2.7.0, and the demo persons match.
#[test]
fn doelen_passen_op_de_specificatie() {
    let mut n = 0;
    for doel in doelen()["purposes"].as_array().unwrap() {
        for toegang in doel["access"].as_object().unwrap().values() {
            for veld in toegang["brp"]["fields"].as_array().unwrap() {
                assert!(veld_bestaat(veld.as_str().unwrap()), "{veld}");
                n += 1;
            }
        }
    }
    assert!(n > 5);
    for (wie, bsn) in ONTVANGERS {
        assert_eq!(identiteiten()[format!("https://id.example.nl/{wie}")], bsn);
    }
}
