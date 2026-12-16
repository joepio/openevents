//! Does the fictional BRP keep to the official specification? With `BRP_CONTRACT_URL`
//! (and `BRP_CONTRACT_KEY`) the same questions go to another BRP, such as the mock RvIG
//! publishes: `cargo test -p openevents-brp-proef -- --ignored`.

use openevents_brp_proef::{router, veld_bestaat, AUTORISATIE, PAD, SLEUTEL, SPEC};
use serde_json::{json, Value};

async fn start() -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}{PAD}", listener.local_addr().unwrap());
    tokio::spawn(async move {
        axum::serve(listener, router(SLEUTEL, AUTORISATIE))
            .await
            .unwrap()
    });
    url
}
async fn vraag(url: &str, sleutel: &str, body: Value) -> (u16, Value) {
    let r = reqwest::Client::new()
        .post(url)
        .header("x-api-key", sleutel)
        .json(&body)
        .send()
        .await
        .unwrap();
    (r.status().as_u16(), r.json().await.unwrap())
}
/// Errors against a schema from the official OpenAPI document.
fn fouten(schema: &str, v: &Value) -> Vec<String> {
    let mut s = json!({ "$ref": format!("#/components/schemas/{schema}") });
    s["components"] = SPEC["components"].clone();
    let validator = jsonschema::validator_for(&s).unwrap();
    validator
        .iter_errors(v)
        .map(|e| format!("{}: {e}", e.instance_path))
        .collect()
}
fn raadpleeg(bsn: Value, fields: Value) -> Value {
    json!({ "type": "RaadpleegMetBurgerservicenummer", "burgerservicenummer": bsn, "fields": fields })
}
/// Every path in an answer, so a field the specification does not know shows up.
fn paden(v: &Value, hier: &str, uit: &mut Vec<String>) {
    match v {
        Value::Object(o) => o.iter().for_each(|(k, v)| {
            let pad = if hier.is_empty() {
                k.clone()
            } else {
                format!("{hier}.{k}")
            };
            paden(v, &pad, uit)
        }),
        Value::Array(a) => a.iter().for_each(|v| paden(v, hier, uit)),
        _ => uit.push(hier.into()),
    }
}

#[tokio::test]
async fn antwoorden_passen_op_de_officiele_specificatie() {
    let url = start().await;
    let bsns = json!([
        "000000012",
        "000000024",
        "000000036",
        "000000048",
        "000000061",
        "000000073"
    ]);
    let (status, v) = vraag(&url, SLEUTEL, raadpleeg(bsns, json!(AUTORISATIE))).await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["personen"].as_array().unwrap().len(), 6);
    assert_eq!(
        fouten("RaadpleegMetBurgerservicenummerResponse", &v),
        Vec::<String>::new()
    );
    let mut alle = vec![];
    v["personen"]
        .as_array()
        .unwrap()
        .iter()
        .for_each(|p| paden(p, "", &mut alle));
    for pad in alle {
        let auto = ["inOnderzoek", "geheimhouding", "opschorting"]
            .iter()
            .any(|a| pad.contains(a));
        assert!(
            auto || veld_bestaat(&pad),
            "{pad} staat niet in de specificatie"
        );
    }
    // The check itself notices a wrong answer.
    let krom = json!({ "type": "x", "personen": [{ "leeftijd": "oud" }] });
    assert!(!fouten("RaadpleegMetBurgerservicenummerResponse", &krom).is_empty());
}

#[tokio::test]
async fn alleen_gevraagde_velden_plus_wat_altijd_meekomt() {
    let url = start().await;
    let f = json!(["adressering.adresregel1"]);
    let (_, v) = vraag(&url, SLEUTEL, raadpleeg(json!(["000000012"]), f.clone())).await;
    assert_eq!(
        v["personen"][0],
        json!({ "adressering": { "adresregel1": "Kerkstraat 1" } })
    );
    let (_, v) = vraag(&url, SLEUTEL, raadpleeg(json!(["000000024"]), f.clone())).await;
    assert_eq!(v["personen"][0]["geheimhoudingPersoonsgegevens"], true);
    let (_, v) = vraag(&url, SLEUTEL, raadpleeg(json!(["000000036"]), f.clone())).await;
    let onderzoek = &v["personen"][0]["adressering"]["inOnderzoek"];
    assert_eq!(onderzoek["adresregel1"], true);
    assert!(onderzoek.get("adresregel2").is_none(), "{onderzoek}");
    let (_, v) = vraag(&url, SLEUTEL, raadpleeg(json!(["000000048"]), f.clone())).await;
    assert_eq!(
        v["personen"][0]["opschortingBijhouding"]["reden"]["code"],
        "O"
    );
    let (_, v) = vraag(&url, SLEUTEL, raadpleeg(json!(["000000073"]), f.clone())).await;
    assert_eq!(
        v["personen"][0]["adressering"]["indicatieVastgesteldVerblijftNietOpAdres"],
        true
    );
    let (_, v) = vraag(
        &url,
        SLEUTEL,
        raadpleeg(json!(["000000012"]), json!(["leeftijd"])),
    )
    .await;
    assert_eq!(v["personen"][0], json!({ "leeftijd": 46 }));
    let (status, v) = vraag(&url, SLEUTEL, raadpleeg(json!(["000000085"]), f)).await;
    assert_eq!((status, &v["personen"]), (200, &json!([])));
}

#[tokio::test]
async fn foute_vragen_krijgen_de_officiele_fout() {
    let url = start().await;
    let een = json!(["000000012"]);
    let velden = json!(["leeftijd"]);
    for (body, code, naam) in [
        (
            raadpleeg(Value::Null, velden.clone()),
            "required",
            "burgerservicenummer",
        ),
        (
            raadpleeg(json!([]), velden.clone()),
            "minItems",
            "burgerservicenummer",
        ),
        (
            raadpleeg(json!("000000012"), velden.clone()),
            "array",
            "burgerservicenummer",
        ),
        (
            raadpleeg(json!(["12"]), velden.clone()),
            "pattern",
            "burgerservicenummer[0]",
        ),
        (raadpleeg(een.clone(), Value::Null), "required", "fields"),
        (raadpleeg(een.clone(), json!([])), "minItems", "fields"),
        (
            raadpleeg(een.clone(), json!(["leeftijd", "bestaatniet"])),
            "fields",
            "fields[1]",
        ),
        (
            raadpleeg(een.clone(), json!(["geheimhoudingPersoonsgegevens"])),
            "fields",
            "fields[0]",
        ),
        (
            raadpleeg(een.clone(), json!(["adressering.inOnderzoek"])),
            "fields",
            "fields[0]",
        ),
    ] {
        let (status, v) = vraag(&url, SLEUTEL, body).await;
        assert_eq!(
            (status, &v["code"]),
            (400, &json!("paramsValidation")),
            "{v}"
        );
        assert_eq!(v["invalidParams"][0]["code"], code, "{v}");
        assert_eq!(v["invalidParams"][0]["name"], naam, "{v}");
    }
    let (status, v) = vraag(&url, SLEUTEL, raadpleeg(een.clone(), json!(["partners"]))).await;
    assert_eq!((status, &v["code"]), (403, &json!("autorisation")));
    let (status, _) = vraag(&url, "fout", raadpleeg(een, velden)).await;
    assert_eq!(status, 401);
}

#[test]
fn veldnamen_komen_uit_de_specificatie() {
    for goed in [
        "naam.volledigeNaam",
        "adressering.aanschrijfwijze.naam",
        "verblijfplaats.verblijfadres.postcode",
        "partners.naam.geslachtsnaam",
        "geboorte.datum.langFormaat",
    ] {
        assert!(veld_bestaat(goed), "{goed}");
    }
    for fout in [
        "",
        "adres",
        "naam.adresregel1",
        "leeftijd.x",
        "rni",
        "naam.inOnderzoek",
    ] {
        assert!(!veld_bestaat(fout), "{fout}");
    }
}

/// The questions OpenEvents asks, put to another implementation. 999993653 is a person
/// in the published RvIG test data.
#[tokio::test]
#[ignore = "needs BRP_CONTRACT_URL"]
async fn andere_brp_geeft_dezelfde_vorm() {
    let url = std::env::var("BRP_CONTRACT_URL").expect("BRP_CONTRACT_URL");
    let sleutel = std::env::var("BRP_CONTRACT_KEY").unwrap_or_default();
    let f = json!(["adressering.adresregel1", "adressering.aanhef"]);
    let (status, v) = vraag(&url, &sleutel, raadpleeg(json!(["999993653"]), f)).await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(
        fouten("RaadpleegMetBurgerservicenummerResponse", &v),
        Vec::<String>::new()
    );
    assert!(
        v["personen"][0]["adressering"]["adresregel1"].is_string(),
        "{v}"
    );
}
