//! A bezwaarprocedure from start to finish, with the bezwaar module (examples/modules)
//! in the WASM sandbox: termijnen, herstel, horen, verdagen, a deadline that passes,
//! several besluiten in one zaak (beslissing op bezwaar, dwangsom, nieuw besluit, a\n//! second beslissing after vernietiging), and the berichten the module sends.

use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::Router;
use chrono::{Duration as Days, Utc};
use http_body_util::BodyExt;
use openevents_core::kv::MemoryStore;
use openevents_core::Register;
use openevents_modules::ModuleHost;
use openevents_server::auth::{AuthConfig, Tickets};
use openevents_server::{router, AppState};
use serde_json::{json, Value};
use tower::ServiceExt;

const ADMIN: &str = "dev:urn:admin";
const JAN: &str = "dev:https://id.example.nl/jan|rol=inwoner";
const KAREL: &str = "dev:https://id.example.nl/karel|rol=inwoner";
const BRAM: &str = "dev:https://id.example.nl/bram|rol=medewerker|team=bezwaar";
const BZ: &str = "urn:uuid:bezwaar-1";
const P: &str = "nl.vng.bezwaar";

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

async fn handeling(app: &Router, token: &str, soort: &str, data: Value) -> (StatusCode, Value) {
    let ev = json!({ "specversion": "1.0", "id": uuid(), "source": "urn:test",
        "type": format!("{P}.bezwaar.{soort}"), "subject": BZ, "data": data });
    call(app, "POST", "/events", token, Some(ev)).await
}

fn uuid() -> String {
    format!("{:x}", Utc::now().timestamp_nanos_opt().unwrap())
}

fn enc(s: &str) -> String {
    s.replace(':', "%3A")
        .replace('/', "%2F")
        .replace('+', "%2B")
}

async fn bezwaar(app: &Router) -> Value {
    call(app, "GET", &format!("/subjects/{}", enc(BZ)), BRAM, None)
        .await
        .1
}

/// The bericht of this kind, once the module has reacted (that runs on its own).
async fn bericht(app: &Router, token: &str, soort: &str) -> Value {
    for _ in 0..100 {
        let (s, v) = call(
            app,
            "GET",
            &format!("/subjects/{}", enc(&format!("{BZ}/bericht/{soort}"))),
            token,
            None,
        )
        .await;
        if s == StatusCode::OK {
            return v;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    panic!("no bericht {soort}");
}

async fn besluit(app: &Router, token: &str, n: u32) -> Value {
    for _ in 0..100 {
        let (s, v) = call(
            app,
            "GET",
            &format!("/subjects/{}", enc(&format!("{BZ}/besluit/{n}"))),
            token,
            None,
        )
        .await;
        if s == StatusCode::OK {
            return v;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    panic!("no besluit {n}");
}

#[tokio::test]
async fn bezwaar_from_start_to_finish() {
    let _ = tracing_subscriber::fmt().with_test_writer().try_init();
    let state = state();
    openevents_server::modules::install(&state).await;
    tokio::spawn(openevents_server::modules::run_reactions(state.clone()));
    let app = router(state);
    let (_, mods) = call(&app, "GET", "/modules", JAN, None).await;
    assert!(mods["modules"]
        .as_array()
        .unwrap()
        .iter()
        .any(|m| m["id"] == json!("bezwaar")));

    // Indienen, zonder gronden: onvolledig, met een hersteltermijn (art. 6:6).
    let besluit_op = (Utc::now() - Days::days(10)).format("%Y-%m-%d").to_string();
    let (s, v) = handeling(
        &app,
        JAN,
        "ingediend",
        json!({ "besluit": "VG-2026-000001", "datumBesluit": besluit_op }),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{v}");
    let b = bezwaar(&app).await;
    assert_eq!(b["status"], json!("onvolledig"));
    assert_eq!(b["tijdig"], json!(true));
    assert_eq!(b["indiener"], json!("https://id.example.nl/jan"));
    // Beslistermijn: zes weken na het einde van de bezwaartermijn (art. 7:10), dus
    // twaalf weken na het besluit, niet zes weken na vandaag.
    assert!(
        b["termijnEinde"].as_str().unwrap().starts_with(
            &(chrono::NaiveDate::parse_from_str(&besluit_op, "%Y-%m-%d").unwrap() + Days::days(84))
                .to_string()
        ),
        "{b}"
    );
    let ontvangst = bericht(&app, JAN, "ontvangstbevestiging").await;
    assert!(
        ontvangst["tekst"].as_str().unwrap().contains("art. 6:6"),
        "{ontvangst}"
    );
    assert_eq!(ontvangst["aan"], json!("https://id.example.nl/jan"));

    // Een ander kan er niet bij; het dubbel indienen wordt geweigerd.
    let (s, _) = call(&app, "GET", &format!("/subjects/{}", enc(BZ)), KAREL, None).await;
    assert!(s == StatusCode::FORBIDDEN || s == StatusCode::NOT_FOUND);
    let (s, v) = handeling(
        &app,
        JAN,
        "ingediend",
        json!({ "besluit": "x", "datumBesluit": besluit_op }),
    )
    .await;
    assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(v["detail"].as_str().unwrap().contains("bestaat al"), "{v}");

    // Alleen de indiener vult aan; daarna in behandeling, hersteltermijn weg.
    let (s, _) = handeling(&app, KAREL, "gronden-aangevuld", json!({ "gronden": "x" })).await;
    assert_eq!(s, StatusCode::FORBIDDEN, "the profile: only the indiener");
    let (s, v) = handeling(
        &app,
        JAN,
        "gronden-aangevuld",
        json!({ "gronden": "De dakkapel past wel in het bestemmingsplan." }),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{v}");
    let b = bezwaar(&app).await;
    assert_eq!(b["status"], json!("in-behandeling"));
    let (_, w) = call(
        &app,
        "GET",
        &format!("/subjects/{}", enc(&format!("{BZ}/wekker/herstel"))),
        BRAM,
        None,
    )
    .await;
    assert_eq!(w["status"], json!("geannuleerd"));

    // Niet beslissen zonder horen (art. 7:2); een inwoner beslist sowieso niet.
    let (s, v) = handeling(
        &app,
        BRAM,
        "besloten",
        json!({ "uitkomst": "ongegrond", "motivering": "Past niet." }),
    )
    .await;
    assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(v["detail"].as_str().unwrap().contains("7:2"), "{v}");

    // Een hoorzitting na de beslistermijn kan niet; verdagen kan één keer.
    let te_laat = (Utc::now() + Days::days(200)).to_rfc3339();
    let (s, v) = handeling(
        &app,
        BRAM,
        "hoorzitting-gepland",
        json!({ "datum": te_laat }),
    )
    .await;
    assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY, "{v}");
    let voor = b["termijnEinde"].as_str().unwrap().to_string();
    let (s, v) = handeling(
        &app,
        BRAM,
        "verdaagd",
        json!({ "reden": "advies van de omgevingsdienst nodig" }),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{v}");
    let b = bezwaar(&app).await;
    assert!(b["termijnEinde"].as_str().unwrap() > voor.as_str());
    bericht(&app, JAN, "verdaging").await;
    let (s, v) = handeling(&app, BRAM, "verdaagd", json!({ "reden": "nog meer tijd" })).await;
    assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(v["detail"].as_str().unwrap().contains("7:10 lid 4"), "{v}");

    // De tijd verstrijkt: eerst de waarschuwing voor het team, dan te laat.
    let termijn =
        chrono::DateTime::parse_from_rfc3339(b["termijnEinde"].as_str().unwrap()).unwrap();
    let (s, v) = call(
        &app,
        "POST",
        &format!(
            "/modules/wekkers?nu={}",
            enc(&(termijn - Days::days(3)).to_rfc3339())
        ),
        JAN,
        None,
    )
    .await;
    assert_eq!(
        s,
        StatusCode::FORBIDDEN,
        "only an admin turns the clock: {v}"
    );
    let (_, v) = call(
        &app,
        "POST",
        &format!(
            "/modules/wekkers?nu={}",
            enc(&(termijn - Days::days(3)).to_rfc3339())
        ),
        ADMIN,
        None,
    )
    .await;
    assert_eq!(
        v["afgegaan"],
        json!([format!("{BZ}/wekker/beslistermijn-bijna")]),
        "{v}"
    );
    let team = bericht(&app, BRAM, "termijn-bijna").await;
    assert_eq!(team["aan"], json!("team:bezwaar"));
    let (_, v) = call(
        &app,
        "POST",
        &format!(
            "/modules/wekkers?nu={}",
            enc(&(termijn + Days::days(1)).to_rfc3339())
        ),
        ADMIN,
        None,
    )
    .await;
    assert_eq!(
        v["afgegaan"],
        json!([format!("{BZ}/wekker/beslistermijn")]),
        "{v}"
    );
    assert_eq!(bezwaar(&app).await["status"], json!("termijn-verstreken"));
    let laat = bericht(&app, JAN, "termijn-verstreken").await;
    assert!(laat["tekst"].as_str().unwrap().contains("4:17"));
    // A wekker goes off once.
    let (_, v) = call(
        &app,
        "POST",
        &format!(
            "/modules/wekkers?nu={}",
            enc(&(termijn + Days::days(2)).to_rfc3339())
        ),
        ADMIN,
        None,
    )
    .await;
    assert_eq!(v["afgegaan"], json!([]));

    // Te laat: Jan stelt in gebreke (art. 4:17), een maand geleden ontvangen.
    let ingebreke = (Utc::now() - Days::days(30)).format("%Y-%m-%d").to_string();
    let (s, v) = handeling(&app, KAREL, "in-gebreke-gesteld", json!({})).await;
    assert_eq!(
        s,
        StatusCode::FORBIDDEN,
        "the profile: indiener or staff; {v}"
    );
    let (s, v) = handeling(
        &app,
        JAN,
        "in-gebreke-gesteld",
        json!({ "ontvangen": ingebreke }),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{v}");

    // Jan ziet af van horen; Bram beslist, te laat maar gegrond. Nog geen nieuw besluit.
    let (s, v) = handeling(&app, JAN, "afgezien-van-horen", json!({})).await;
    assert_eq!(s, StatusCode::CREATED, "{v}");
    let (s, v) = handeling(
        &app,
        BRAM,
        "besloten",
        json!({ "uitkomst": "gegrond", "motivering": "De dakkapel past binnen het plan." }),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{v}");
    let b = bezwaar(&app).await;
    assert_eq!(b["status"], json!("nieuw-besluit-nodig"));
    assert_eq!(b["beslissingOpBezwaar"], json!(format!("{BZ}/besluit/1")));
    let b1 = besluit(&app, JAN, 1).await;
    assert_eq!(b1["soort"], json!("beslissing-op-bezwaar"));
    assert_eq!(b1["uitkomst"], json!("gegrond"));
    assert_eq!(b1["binnenTermijn"], json!(true));
    let beslissing = bericht(&app, JAN, "beslissing-1").await;
    assert!(
        beslissing["tekst"]
            .as_str()
            .unwrap()
            .contains("we herroepen het besluit"),
        "{beslissing}"
    );

    // Tweede besluit, vanzelf: de dwangsom (art. 4:18), uitgerekend door de module.
    // Twee weken na de ingebrekestelling, dan 16 dagen en een deel: 17 dagen,
    // 14 x 23 + 3 x 35 euro.
    let ds = bericht(&app, JAN, "dwangsom").await;
    let b2 = besluit(&app, JAN, 2).await;
    assert_eq!(b2["soort"], json!("dwangsom"));
    assert_eq!(b2["dagen"], json!(17), "{b2}");
    assert_eq!(b2["bedrag"].as_f64(), Some(427.0), "{b2}");
    assert!(ds["tekst"].as_str().unwrap().contains("427 euro"), "{ds}");
    // Een dwangsom stelt alleen de module vast (het profiel: rol systeem).
    let (s, _) = handeling(&app, BRAM, "dwangsom-vastgesteld", json!({})).await;
    assert_eq!(s, StatusCode::FORBIDDEN, "only the module");

    // Nog een keer beslissen op bezwaar kan niet; wel het nieuwe besluit (art. 7:11).
    let (s, v) = handeling(
        &app,
        BRAM,
        "besloten",
        json!({ "uitkomst": "ongegrond", "motivering": "Toch niet." }),
    )
    .await;
    assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY, "{v}");
    let (s, v) = handeling(
        &app,
        BRAM,
        "nieuw-besluit-genomen",
        json!({ "inhoud": "Vergunning voor de dakkapel verleend.", "motivering": "Past binnen het plan." }),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{v}");
    let b3 = besluit(&app, JAN, 3).await;
    assert_eq!(b3["soort"], json!("nieuw-besluit"));
    assert_eq!(b3["vervangt"], json!("VG-2026-000001"));
    assert_eq!(b3["opGrondVan"], json!(format!("{BZ}/besluit/1")));
    assert_eq!(bezwaar(&app).await["status"], json!("besloten"));
    bericht(&app, JAN, "nieuw-besluit-3").await;

    // Een buurman gaat in beroep; de rechter vernietigt de beslissing op bezwaar. Het
    // bezwaar ligt weer open, met een nieuwe termijn en weer wekkers.
    let (s, _) = handeling(&app, JAN, "vernietigd", json!({ "uitspraak": "x" })).await;
    assert_eq!(s, StatusCode::FORBIDDEN, "the profile: only staff");
    let (s, v) = handeling(
        &app,
        BRAM,
        "vernietigd",
        json!({ "uitspraak": "ECLI:NL:RBMNE:2027:123" }),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{v}");
    let b = bezwaar(&app).await;
    assert_eq!(b["status"], json!("in-behandeling"));
    assert_eq!(besluit(&app, JAN, 1).await["status"], json!("vernietigd"));
    let (_, w) = call(
        &app,
        "GET",
        &format!("/subjects/{}", enc(&format!("{BZ}/wekker/beslistermijn"))),
        BRAM,
        None,
    )
    .await;
    assert_eq!(w["status"], json!("gepland"));
    assert_eq!(w["op"], b["termijnEinde"]);

    // Opnieuw beslissen: deels gegrond, met per grond een oordeel, en meteen het
    // nieuwe besluit. Twee besluiten in één handeling.
    let (s, v) = handeling(
        &app,
        BRAM,
        "besloten",
        json!({ "uitkomst": "deels-gegrond", "motivering": "Zie de oordelen." }),
    )
    .await;
    assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(v["detail"].as_str().unwrap().contains("per grond"), "{v}");
    let (s, v) = handeling(
        &app,
        BRAM,
        "besloten",
        json!({
            "uitkomst": "deels-gegrond",
            "motivering": "De dakkapel mag, de hoogte niet.",
            "oordelen": [
                { "grond": "dakkapel past in het plan", "oordeel": "gegrond" },
                { "grond": "hoogte 3 meter", "oordeel": "ongegrond" }
            ],
            "nieuwBesluit": "Vergunning voor een dakkapel van hoogstens 2 meter."
        }),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{v}");
    let b = bezwaar(&app).await;
    assert_eq!(b["status"], json!("besloten"));
    assert_eq!(b["aantalBesluiten"], json!(5));
    let b4 = besluit(&app, JAN, 4).await;
    assert_eq!(b4["vervangt"], json!(format!("{BZ}/besluit/1")));
    assert_eq!(b4["uitkomst"], json!("deels-gegrond"));
    assert_eq!(besluit(&app, JAN, 5).await["soort"], json!("nieuw-besluit"));
    let opnieuw = bericht(&app, JAN, "beslissing-4").await;
    assert!(
        opnieuw["tekst"]
            .as_str()
            .unwrap()
            .contains("opnieuw beslist"),
        "{opnieuw}"
    );

    // All besluiten of the zaak, as Jan sees them: a query, no list on the zaak.
    let (s, v) = call(
        &app,
        "POST",
        "/query",
        JAN,
        Some(json!({ "type": format!("{P}.besluit"), "filter": format!("zaak = '{BZ}'") })),
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{v}");
    assert_eq!(v["results"].as_array().unwrap().len(), 5, "{v}");
    let (_, v) = call(
        &app,
        "POST",
        "/query",
        KAREL,
        Some(json!({ "type": format!("{P}.besluit"), "filter": format!("zaak = '{BZ}'") })),
    )
    .await;
    assert_eq!(v["results"].as_array().map(|r| r.len()), Some(0), "{v}");

    // Everything the module did is in the log, as the module.
    let (_, evs) = call(
        &app,
        "GET",
        &format!("/subjects/{}/events", enc(BZ)),
        BRAM,
        None,
    )
    .await;
    let list = evs.as_array().or(evs["events"].as_array()).unwrap().clone();
    let types: Vec<&str> = list.iter().filter_map(|e| e["type"].as_str()).collect();
    assert!(
        types.contains(&"nl.vng.bezwaar.bezwaar.termijn-verstreken"),
        "{types:?}"
    );
}
