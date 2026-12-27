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
        def["weergaven"][0]["stappen"][2]["tonenAls"]["gegeven"],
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
            "antwoorden": { "leefgebieden": ["vervoer"], "woonsituatie": "alleen", "voorWie": "mezelf",
            "contact": { "emailadres": "jan@example.nl" } }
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

/// Load examples/modules/basisregistraties/demo.json as the beheerder.
async fn demodata(app: &Router) {
    let data: Vec<Value> = serde_json::from_str(
        &std::fs::read_to_string(root("examples/modules/basisregistraties/demo.json")).unwrap(),
    )
    .unwrap();
    for (actie, prefix) in [
        ("nl.vng.parkeren.gebied.vastgesteld", "nl.vng.parkeren."),
        (
            "nl.vng.basisregistraties.ingeschreven",
            "nl.vng.basisregistraties.",
        ),
    ] {
        let commits: Vec<Value> = data
            .iter()
            .filter(|r| r["type"].as_str().unwrap().starts_with(prefix))
            .map(|r| {
                let mut d = r.clone();
                let o = d.as_object_mut().unwrap();
                let id = o.remove("id").unwrap();
                let ty = o.remove("type").unwrap();
                json!({ "resourceId": id, "type": ty, "resourceData": d })
            })
            .collect();
        let (s, b) = call(
            app,
            "POST",
            "/events",
            Some("dev:urn:admin"),
            Some(json!({
            "specversion": "1.0", "id": actie, "source": "urn:test", "type": actie,
            "subject": commits[0]["resourceId"], "data": { "commits": commits } })),
        )
        .await;
        assert_eq!(s, StatusCode::CREATED, "{b}");
    }
}

#[tokio::test]
async fn voorinvullen_en_adressen() {
    let app = app().await;
    demodata(&app).await;
    const JAN_: &str = "dev:https://id.example.nl/jan|rol=inwoner";

    // Adres opzoeken: drie toevoegingen, een huisletter, niets gevonden, een foute postcode.
    let (_, r) = call(
        &app,
        "GET",
        &format!("{API}/adressen?postcode=1236%20ef&huisnummer=12"),
        Some(JAN_),
        None,
    )
    .await;
    assert_eq!(r["adressen"].as_array().unwrap().len(), 3, "{r}");
    let (_, r) = call(
        &app,
        "GET",
        &format!("{API}/adressen?postcode=1235CD&huisnummer=10&huisletter=a"),
        Some(JAN_),
        None,
    )
    .await;
    assert_eq!(
        r["adressen"][0]["nummeraanduiding"], "urn:bag:molenweg-10a",
        "{r}"
    );
    let (_, r) = call(
        &app,
        "GET",
        &format!("{API}/adressen?postcode=9999ZZ&huisnummer=1"),
        Some(JAN_),
        None,
    )
    .await;
    assert_eq!(r["adressen"], json!([]));
    let (s, _) = call(
        &app,
        "GET",
        &format!("{API}/adressen?postcode=12AB&huisnummer=1"),
        Some(JAN_),
        None,
    )
    .await;
    assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY);

    // Verhuizing: huidig adres vast uit de BRP, partner en kind klaar om mee te verhuizen.
    let (s, inz) = call(
        &app,
        "POST",
        &format!("{API}/inzendingen"),
        Some(JAN_),
        Some(json!({
            "formulier": { "canonicalUrl": "x/formulieren/verhuizing" },
            "antwoorden": { "huidigAdres": { "postcode": "1111AA", "huisnummer": 9 } }
        })),
    )
    .await;
    assert_eq!(s, StatusCode::CREATED, "{inz}");
    assert_eq!(
        inz["antwoorden"]["huidigAdres"]["straat"], "Kerkstraat",
        "vast gegeven wint van wat de client stuurt"
    );
    assert_eq!(inz["voorinvulling"]["/huidigAdres"]["bron"], "BRP");
    assert_eq!(
        inz["antwoorden"]["meeverhuizers"].as_array().unwrap().len(),
        2,
        "{inz}"
    );
    let pad = format!("{API}/inzendingen/{}", inz["uuid"].as_str().unwrap());
    let morgen = (chrono::Utc::now() + chrono::Duration::days(7))
        .format("%Y-%m-%d")
        .to_string();
    let (s, inz) = call(&app, "PATCH", &pad, Some(JAN_), Some(json!({ "antwoorden": {
        "huidigAdres": null,
        "naar": { "postcode": "1236EF", "huisnummer": 12, "huisnummertoevoeging": "2", "straat": "Havenweg", "woonplaats": "Demodam", "nummeraanduiding": "urn:bag:havenweg-12-2" },
        "datum": morgen, "woning": "huur",
        "meeverhuizers": [ { "persoon": "urn:brp:els", "naam": "Mira Jansen", "verhuistMee": true }, { "persoon": "urn:brp:tim", "naam": "Tim Jansen", "verhuistMee": false } ],
        "contact": { "emailadres": "jan@example.nl" } } }))).await;
    assert_eq!(s, StatusCode::OK, "{inz}");
    assert_eq!(
        inz["antwoorden"]["huidigAdres"]["straat"], "Kerkstraat",
        "wissen van een vast gegeven telt niet"
    );
    assert_eq!(
        inz["antwoorden"]["meeverhuizers"][0]["persoon"], "urn:brp:mira",
        "persoon in de lijst staat vast"
    );
    let (s, inz) = call(
        &app,
        "PATCH",
        &pad,
        Some(JAN_),
        Some(json!({ "status": "ingediend" })),
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{inz}");
    let (_, v) = call(
        &app,
        "GET",
        &format!(
            "/subjects/{}",
            inz["resultaat"]["urn"]
                .as_str()
                .unwrap()
                .replace(':', "%3A")
        ),
        Some(JAN_),
        None,
    )
    .await;
    let v = v.to_string();
    assert!(
        v.contains("urn:bag:havenweg-12-2")
            && v.contains("urn:brp:mira")
            && !v.contains("urn:brp:tim"),
        "{v}"
    );

    // Parkeervergunning: kenteken uit de RDW, contact van de vorige inzending; kleine letters zonder streepjes mag.
    let (_, inz) = call(
        &app,
        "POST",
        &format!("{API}/inzendingen"),
        Some(JAN_),
        Some(json!({
        "formulier": { "canonicalUrl": "x/formulieren/parkeervergunning" } })),
    )
    .await;
    assert_eq!(inz["antwoorden"]["kenteken"], "AB-123-C", "{inz}");
    assert_eq!(inz["antwoorden"]["contact"]["emailadres"], "jan@example.nl");
    assert_eq!(inz["voorinvulling"]["/contact"]["bron"], "eerder ingevuld");
    let pad = format!("{API}/inzendingen/{}", inz["uuid"].as_str().unwrap());
    let (s, inz) = call(
        &app,
        "PATCH",
        &pad,
        Some(JAN_),
        Some(json!({ "antwoorden": { "kenteken": "ab123c" }, "status": "ingediend" })),
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{inz}");
    let (_, v) = call(
        &app,
        "GET",
        &format!(
            "/subjects/{}",
            inz["resultaat"]["urn"]
                .as_str()
                .unwrap()
                .replace(':', "%3A")
        ),
        Some(JAN_),
        None,
    )
    .await;
    assert!(
        v.to_string().contains("\"kenteken\":\"AB-123-C\""),
        "kenteken zoals de RDW het schrijft: {v}"
    );
}

/// Every formulier hangs together: each element points at a gegeven that exists in the
/// gegevensschema, each tonenAls too, and every gegeven that is required (also via
/// if/then) has an element to fill it in. A lab finding: the same rule lives in the
/// gegevensschema and the weergave, so they need a check.
#[tokio::test]
async fn weergaven_dekken_het_gegevensschema() {
    fn schema_op<'a>(s: &'a Value, pointer: &str) -> Option<&'a Value> {
        let mut s = s;
        for d in pointer.split('/').skip(1) {
            s = if d.chars().all(|c| c.is_ascii_digit()) {
                s.get("items")?
            } else {
                s["properties"].get(d).or_else(|| {
                    s["allOf"]
                        .as_array()?
                        .iter()
                        .find_map(|x| x["then"]["properties"].get(d))
                })?
            };
        }
        Some(s)
    }
    fn elementen(els: &Value, basis: &str, uit: &mut Vec<(String, Option<String>)>) {
        for el in els.as_array().into_iter().flatten() {
            let tonen = el["tonenAls"]["gegeven"]
                .as_str()
                .map(|g| format!("{basis}{g}"));
            if let Some(g) = el["gegeven"].as_str() {
                let p = format!("{basis}{g}");
                uit.push((p.clone(), tonen));
                if el.get("elementen").is_some() {
                    let sub = if el["elementen"].is_array() {
                        format!("{p}/0")
                    } else {
                        p.clone()
                    };
                    elementen(&el["elementen"], &sub, uit);
                }
            } else if let Some(t) = tonen {
                uit.push((String::new(), Some(t)));
            }
        }
    }
    let app = app().await;
    let (_, lijst) = call(&app, "GET", &format!("{API}/formulieren"), None, None).await;
    let mut fouten = vec![];
    for f in lijst["results"].as_array().unwrap() {
        let id = f["canonicalUrl"]
            .as_str()
            .unwrap()
            .rsplit('/')
            .next()
            .unwrap();
        let (_, def) = call(&app, "GET", &format!("{API}/formulieren/{id}"), None, None).await;
        let schema = &def["gegevensschema"];
        for w in def["weergaven"].as_array().unwrap() {
            let mut els = vec![];
            for st in w["stappen"].as_array().unwrap() {
                if let Some(t) = st["tonenAls"]["gegeven"].as_str() {
                    els.push((String::new(), Some(t.to_string())));
                }
                elementen(&st["elementen"], "", &mut els);
            }
            for (p, t) in &els {
                if !p.is_empty() && schema_op(schema, p).is_none() {
                    fouten.push(format!(
                        "{id}: element {p} staat niet in het gegevensschema"
                    ));
                }
                if let Some(t) = t {
                    if schema_op(schema, t).is_none() {
                        fouten.push(format!(
                            "{id}: tonenAls {t} staat niet in het gegevensschema"
                        ));
                    }
                }
            }
            let gedekt = |p: &str| {
                els.iter().any(|(e, _)| {
                    e == p || e.starts_with(&format!("{p}/")) || p.starts_with(&format!("{e}/"))
                })
            };
            let mut verplicht: Vec<String> = schema["required"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|r| r.as_str())
                .map(|r| format!("/{r}"))
                .collect();
            for x in schema["allOf"].as_array().into_iter().flatten() {
                verplicht.extend(
                    x["then"]["required"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(|r| r.as_str())
                        .map(|r| format!("/{r}")),
                );
                for (k, v) in x["then"]["properties"].as_object().into_iter().flatten() {
                    verplicht.extend(
                        v["required"]
                            .as_array()
                            .into_iter()
                            .flatten()
                            .filter_map(|r| r.as_str())
                            .map(|r| format!("/{k}/{r}")),
                    );
                }
            }
            for p in verplicht {
                if !gedekt(&p) {
                    fouten.push(format!("{id}: verplicht gegeven {p} heeft geen element"));
                }
            }
        }
    }
    assert!(fouten.is_empty(), "{}", fouten.join("\n"));
}

#[tokio::test]
async fn every_screen_links_to_the_others() {
    const SCHERMEN: [&str; 4] = ["/mijnoverheid", "/formulieren", "/werkplek", "/ui"];
    let app = app().await;
    for pad in SCHERMEN {
        let req = Request::get(pad).body(Body::empty()).unwrap();
        let res = app.clone().oneshot(req).await.unwrap();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        let html = String::from_utf8(bytes.to_vec()).unwrap();
        for ander in SCHERMEN {
            assert!(html.contains(&format!(r#"<a href="{ander}""#)), "{pad}");
        }
        assert!(html.contains(&format!(r#"<a href="{pad}" aria-current="page">"#)));
    }
}
