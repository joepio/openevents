//! Wat het fictieve DSO-LV afdwingt, zodat een koppeling er niet omheen kan: de sleutel,
//! statussen die maar een kant op gaan, berichten van hoogstens 512 tekens, geen dubbele
//! samenwerking of kennisgeving bij een herhaalde vraag, en versies van een verzoek.

use openevents_dso_proef::{hash, router, AFHANDELEN, DROP, SAMENWERKEN, SLEUTEL};
use serde_json::{json, Value};

async fn start() -> String {
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", l.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(l, router(SLEUTEL, None)).await.unwrap() });
    url
}
async fn doe(m: reqwest::Method, url: &str, sleutel: &str, body: Option<Value>) -> (u16, Value) {
    let mut r = reqwest::Client::new()
        .request(m, url)
        .header("x-api-key", sleutel);
    if let Some(b) = body {
        r = r.json(&b);
    }
    let r = r.send().await.unwrap();
    (r.status().as_u16(), r.json().await.unwrap_or(Value::Null))
}
use reqwest::Method as M;

#[tokio::test]
async fn verzoek_met_versies_en_documenten() {
    let u = start().await;
    let (s, v) = doe(
        M::POST,
        &format!("{u}/proef/verzoeken"),
        "",
        Some(
            json!({ "verzoeknummer": "1000001", "typeVerzoek": "aanvraag vergunning",
        "bijlagen": [ { "documentId": "d1", "bestandsnaam": "a.pdf", "inhoud": "A" } ] }),
        ),
    )
    .await;
    assert_eq!(s, 201, "{v}");
    assert_eq!(v["afgeleverd"], false, "zonder afleveradres");
    let (s, _) = doe(
        M::GET,
        &format!("{u}{AFHANDELEN}/verzoeken/1000001"),
        "fout",
        None,
    )
    .await;
    assert_eq!(s, 401);
    doe(
        M::POST,
        &format!("{u}/proef/verzoeken"),
        "",
        Some(json!({ "soort": "aanvullen", "verzoeknummer": "1000001",
        "bijlagen": [ { "documentId": "d2", "bestandsnaam": "b.pdf", "inhoud": "B" } ] })),
    )
    .await;
    let (_, v1) = doe(
        M::GET,
        &format!("{u}{AFHANDELEN}/verzoeken/1000001?versie=1"),
        SLEUTEL,
        None,
    )
    .await;
    let (_, v2) = doe(
        M::GET,
        &format!("{u}{AFHANDELEN}/verzoeken/1000001"),
        SLEUTEL,
        None,
    )
    .await;
    assert_eq!(v1["bijlagen"].as_array().unwrap().len(), 1);
    assert_eq!(
        (v2["versie"].clone(), v2["soort"].clone()),
        (json!(2), json!("aanvullen"))
    );
    assert_eq!(v2["bijlagen"][1]["hash"], hash(b"B"));
    let r = reqwest::Client::new()
        .get(format!("{u}{AFHANDELEN}/documenten/d2"))
        .header("x-api-key", SLEUTEL)
        .send()
        .await
        .unwrap();
    assert_eq!(r.text().await.unwrap(), "B");
    doe(
        M::POST,
        &format!("{u}/proef/verzoeken"),
        "",
        Some(json!({ "soort": "intrekken", "verzoeknummer": "1000001" })),
    )
    .await;
    let (s, _) = doe(
        M::POST,
        &format!("{u}/proef/verzoeken"),
        "",
        Some(json!({ "soort": "aanvullen", "verzoeknummer": "1000001" })),
    )
    .await;
    assert_eq!(s, 409, "na intrekken kan niets meer");
}

#[tokio::test]
async fn actieverzoeken_gaan_een_kant_op() {
    let u = start().await;
    let sw = json!({ "naam": "Dakkapel", "samenwerkDoel": "BEHANDELEN", "referentie": "zaak-1" });
    let (s, a) = doe(
        M::POST,
        &format!("{u}{SAMENWERKEN}/samenwerkingen"),
        SLEUTEL,
        Some(sw.clone()),
    )
    .await;
    assert_eq!(s, 201);
    let (s, b) = doe(
        M::POST,
        &format!("{u}{SAMENWERKEN}/samenwerkingen"),
        SLEUTEL,
        Some(sw),
    )
    .await;
    assert_eq!(
        (s, b["samenwerkingId"].clone()),
        (200, a["samenwerkingId"].clone()),
        "dezelfde referentie, dezelfde samenwerking"
    );
    let id = a["samenwerkingId"].as_str().unwrap();
    let pad = format!("{u}{SAMENWERKEN}/samenwerkingen/{id}/actieverzoeken");
    let (s, _) = doe(
        M::POST,
        &pad,
        SLEUTEL,
        Some(json!({ "ontvanger": { "oin": "12345678901234567890" }, "onderwerp": "x" })),
    )
    .await;
    assert_eq!(s, 422, "onbekende ontvanger");
    let (s, _) = doe(M::POST, &pad, SLEUTEL, Some(json!({ "ontvanger": { "oin": "00000003999999991000" }, "onderwerp": "x", "toelichting": "a".repeat(513) }))).await;
    assert_eq!(s, 400, "langer dan 512 tekens");
    let (_, av) = doe(
        M::POST,
        &pad,
        SLEUTEL,
        Some(json!({ "ontvanger": { "oin": "00000003999999991000" }, "onderwerp": "Advies" })),
    )
    .await;
    let av = av["actieverzoekId"].as_str().unwrap().to_string();
    let (s, _) = doe(
        M::PATCH,
        &format!("{u}{SAMENWERKEN}/actieverzoeken/{av}"),
        SLEUTEL,
        Some(json!({ "status": "GEREED" })),
    )
    .await;
    assert_eq!(s, 409, "gereed pas na gereedmelden");
    doe(
        M::POST,
        &format!("{u}/proef/actieverzoeken/{av}/gereedmelden"),
        "",
        Some(json!({ "bericht": "Akkoord." })),
    )
    .await;
    let (s, _) = doe(
        M::POST,
        &format!("{u}/proef/actieverzoeken/{av}/weigeren"),
        "",
        Some(json!({})),
    )
    .await;
    assert_eq!(s, 409);
    let (s, _) = doe(
        M::PATCH,
        &format!("{u}{SAMENWERKEN}/actieverzoeken/{av}"),
        SLEUTEL,
        Some(json!({ "status": "GEREED" })),
    )
    .await;
    assert_eq!(s, 200);
    let (_, n) = doe(
        M::GET,
        &format!("{u}{SAMENWERKEN}/notificaties?vanaf=1"),
        SLEUTEL,
        None,
    )
    .await;
    let statussen: Vec<&str> = n["notificaties"]
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x["status"].as_str().unwrap())
        .collect();
    assert_eq!(statussen, ["GEREEDGEMELD", "GEREED"]);
}

#[tokio::test]
async fn kennisgeving_en_storing() {
    let u = start().await;
    let k = json!({ "soort": "kennisgeving-besluit", "titel": "Omgevingsvergunning verleend", "tekst": "...", "referentie": "pub-1" });
    let (s, a) = doe(
        M::POST,
        &format!("{u}{DROP}/kennisgevingen"),
        SLEUTEL,
        Some(k.clone()),
    )
    .await;
    assert_eq!(s, 201);
    assert!(a["url"]
        .as_str()
        .unwrap()
        .starts_with("https://zoek.officielebekendmakingen.nl/gmb-2027-"));
    let (s, b) = doe(
        M::POST,
        &format!("{u}{DROP}/kennisgevingen"),
        SLEUTEL,
        Some(k),
    )
    .await;
    assert_eq!(
        (s, b["id"].clone()),
        (200, a["id"].clone()),
        "niet twee keer bekendmaken"
    );
    doe(
        M::POST,
        &format!("{u}/proef/storing"),
        "",
        Some(json!({ "aan": true })),
    )
    .await;
    let (s, _) = doe(
        M::GET,
        &format!("{u}{DROP}/kennisgevingen/{}", a["id"].as_str().unwrap()),
        SLEUTEL,
        None,
    )
    .await;
    assert_eq!(s, 503);
}
