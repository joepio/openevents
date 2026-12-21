//! A fictional DSO-LV (Digitaal Stelsel Omgevingswet, landelijke voorziening), for tests
//! and demos. It plays the three parts a gemeente uses when it handles a verzoek:
//!
//! - **Verzoeken afhandelen**: the Omgevingsloket sends a triggerbericht (in reality STAM
//!   XML over Digikoppeling ebMS) that a verzoek is there; the gemeente fetches the
//!   verzoek and its documents, can take it out of its werkmap and can forward it to
//!   another bevoegd gezag.
//! - **Samenwerken** (SWF v5): a samenwerking per verzoek, actieverzoeken to ketenpartners
//!   (veiligheidsregio, waterschap, RCE) with berichten of at most 512 characters and
//!   documents, and a list of notificaties that the gemeente polls.
//! - **DROP**: aanleveren van kennisgevingen for officielebekendmakingen.nl.
//!
//! The shapes follow the published descriptions, not their exact field lists: this is a
//! stand-in to test a koppeling against, with the behaviour that matters (versions,
//! hashes, statuses that only go one way, idempotent creation, an outage). Everything
//! under `/proef` is not in the real DSO: it plays the initiatiefnemer and the
//! ketenpartner.

#![allow(clippy::result_large_err)]

use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Arc, Mutex};

use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use base64::Engine;
use serde_json::{json, Value};

pub const AFHANDELEN: &str = "/afhandelen/v1";
pub const SAMENWERKEN: &str = "/samenwerken/v5";
pub const DROP: &str = "/drop/v1";
/// The key of the demo gemeente. Fictional, and only accepted by this fictional service.
pub const SLEUTEL: &str = "fictieve-sleutel-dso-demodam";
/// OIN of the fictional gemeente Demodam (bevoegd gezag).
pub const OIN_GEMEENTE: &str = "00000001999999999000";
/// Longest bericht in an actieverzoek, as in SWF v5.
pub const MAX_BERICHT: usize = 512;

/// Ketenpartners this DSO knows, by OIN. Fictional numbers.
pub const PARTNERS: &[(&str, &str)] = &[
    ("00000003999999991000", "Veiligheidsregio Demodam"),
    ("00000003999999992000", "Waterschap De Proefpolder"),
    (
        "00000003999999993000",
        "Rijksdienst voor het Cultureel Erfgoed",
    ),
    ("00000003999999994000", "Provincie Proefland"),
];

#[derive(Default)]
struct Dso {
    teller: u64,
    /// Every version of a verzoek, oldest first.
    verzoeken: BTreeMap<String, Vec<Value>>,
    documenten: BTreeMap<String, (String, Vec<u8>)>,
    werkmap: BTreeSet<String>,
    doorgestuurd: Vec<Value>,
    samenwerkingen: BTreeMap<String, Value>,
    actieverzoeken: BTreeMap<String, Value>,
    notificaties: Vec<Value>,
    kennisgevingen: BTreeMap<String, Value>,
    /// Triggerberichten that did not arrive, to deliver again.
    onafgeleverd: Vec<Value>,
    storing: bool,
}

#[derive(Clone)]
pub struct Proef {
    dso: Arc<Mutex<Dso>>,
    sleutel: String,
    /// Where triggerberichten go, with the key the gemeente expects.
    afleveren: Option<(String, String)>,
}

pub fn router(sleutel: &str, afleveren: Option<(String, String)>) -> Router {
    let proef = Proef {
        dso: Arc::default(),
        sleutel: sleutel.into(),
        afleveren,
    };
    Router::new()
        .route(&format!("{AFHANDELEN}/verzoeken/{{nr}}"), get(verzoek))
        .route(
            &format!("{AFHANDELEN}/verzoeken/{{nr}}/werkmap"),
            axum::routing::delete(uit_werkmap),
        )
        .route(
            &format!("{AFHANDELEN}/verzoeken/{{nr}}/doorsturen"),
            post(doorsturen),
        )
        .route(&format!("{AFHANDELEN}/documenten/{{id}}"), get(document))
        .route(
            &format!("{SAMENWERKEN}/samenwerkingen"),
            post(samenwerking_maken),
        )
        .route(
            &format!("{SAMENWERKEN}/samenwerkingen/{{id}}"),
            get(samenwerking),
        )
        .route(
            &format!("{SAMENWERKEN}/samenwerkingen/{{id}}/actieverzoeken"),
            post(actieverzoek_maken),
        )
        .route(
            &format!("{SAMENWERKEN}/actieverzoeken/{{id}}"),
            get(actieverzoek).patch(actieverzoek_wijzigen),
        )
        .route(
            &format!("{SAMENWERKEN}/actieverzoeken/{{id}}/berichten"),
            post(bericht_gemeente),
        )
        .route(&format!("{SAMENWERKEN}/documenten/{{id}}"), get(document))
        .route(&format!("{SAMENWERKEN}/notificaties"), get(notificaties))
        .route(&format!("{DROP}/kennisgevingen"), post(kennisgeving_maken))
        .route(&format!("{DROP}/kennisgevingen/{{id}}"), get(kennisgeving))
        .route("/proef/verzoeken", post(proef_verzoek))
        .route("/proef/afleveren", post(proef_afleveren))
        .route("/proef/werkmap", get(proef_werkmap))
        .route("/proef/doorgestuurd", get(proef_doorgestuurd))
        .route("/proef/actieverzoeken/{id}/{wat}", post(proef_partner))
        .route("/proef/storing", post(proef_storing))
        .with_state(proef)
}

fn nu() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}
fn fout(status: StatusCode, detail: &str) -> Response {
    (
        status,
        [(header::CONTENT_TYPE, "application/problem+json")],
        Json(json!({ "status": status.as_u16(), "title": status.canonical_reason(), "detail": detail })),
    )
        .into_response()
}
/// A 401 without the key, a 503 during a storing.
fn toegang(p: &Proef, headers: &HeaderMap) -> Result<(), Response> {
    if headers.get("x-api-key").and_then(|v| v.to_str().ok()) != Some(p.sleutel.as_str()) {
        return Err(fout(
            StatusCode::UNAUTHORIZED,
            "Geen of een verkeerde x-api-key.",
        ));
    }
    if p.dso.lock().unwrap().storing {
        return Err(fout(
            StatusCode::SERVICE_UNAVAILABLE,
            "De landelijke voorziening is tijdelijk niet beschikbaar.",
        ));
    }
    Ok(())
}
pub fn hash(inhoud: &[u8]) -> String {
    let d = ring::digest::digest(&ring::digest::SHA256, inhoud);
    format!(
        "sha256-{}",
        base64::engine::general_purpose::STANDARD.encode(d.as_ref())
    )
}
fn partner(oin: &str) -> Option<&'static str> {
    PARTNERS.iter().find(|(o, _)| *o == oin).map(|(_, n)| *n)
}

// ---------- verzoeken afhandelen ----------

#[derive(serde::Deserialize)]
struct VersieVraag {
    versie: Option<usize>,
}
async fn verzoek(
    State(p): State<Proef>,
    headers: HeaderMap,
    Path(nr): Path<String>,
    Query(q): Query<VersieVraag>,
) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    let dso = p.dso.lock().unwrap();
    let Some(versies) = dso.verzoeken.get(&nr) else {
        return fout(StatusCode::NOT_FOUND, "Dit verzoeknummer is onbekend.");
    };
    let v = match q.versie {
        Some(n) => versies.get(n.wrapping_sub(1)),
        None => versies.last(),
    };
    match v {
        Some(v) => Json(v.clone()).into_response(),
        None => fout(StatusCode::NOT_FOUND, "Deze versie bestaat niet."),
    }
}
async fn document(State(p): State<Proef>, headers: HeaderMap, Path(id): Path<String>) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    match p.dso.lock().unwrap().documenten.get(&id) {
        Some((soort, inhoud)) => {
            ([(header::CONTENT_TYPE, soort.clone())], inhoud.clone()).into_response()
        }
        None => fout(StatusCode::NOT_FOUND, "Dit document is onbekend."),
    }
}
async fn uit_werkmap(
    State(p): State<Proef>,
    headers: HeaderMap,
    Path(nr): Path<String>,
) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    if p.dso.lock().unwrap().werkmap.remove(&nr) {
        StatusCode::NO_CONTENT.into_response()
    } else {
        fout(
            StatusCode::NOT_FOUND,
            "Dit verzoek staat niet in de werkmap.",
        )
    }
}
async fn doorsturen(
    State(p): State<Proef>,
    headers: HeaderMap,
    Path(nr): Path<String>,
    Json(b): Json<Value>,
) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    let Some(oin) = b["oin"].as_str().filter(|o| o.len() == 20) else {
        return fout(
            StatusCode::BAD_REQUEST,
            "Geef het OIN (20 cijfers) van het bevoegd gezag.",
        );
    };
    let mut dso = p.dso.lock().unwrap();
    if !dso.verzoeken.contains_key(&nr) {
        return fout(StatusCode::NOT_FOUND, "Dit verzoeknummer is onbekend.");
    }
    dso.werkmap.remove(&nr);
    let d = json!({ "verzoeknummer": nr, "oin": oin, "reden": b["reden"], "tijdstip": nu() });
    dso.doorgestuurd.push(d.clone());
    (StatusCode::ACCEPTED, Json(d)).into_response()
}

// ---------- samenwerken ----------

async fn samenwerking_maken(
    State(p): State<Proef>,
    headers: HeaderMap,
    Json(b): Json<Value>,
) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    let doel = b["samenwerkDoel"].as_str().unwrap_or("");
    if !["BEHANDELEN", "CONCEPTVERZOEK", "TOEZICHT_EN_HANDHAVING"].contains(&doel) {
        return fout(
            StatusCode::BAD_REQUEST,
            "samenwerkDoel is BEHANDELEN, CONCEPTVERZOEK of TOEZICHT_EN_HANDHAVING.",
        );
    }
    let Some(naam) = b["naam"].as_str() else {
        return fout(StatusCode::BAD_REQUEST, "Een samenwerking heeft een naam.");
    };
    let mut dso = p.dso.lock().unwrap();
    // The same referentie twice gives the same samenwerking: a client may retry.
    if let Some(r) = b["referentie"].as_str() {
        if let Some(s) = dso.samenwerkingen.values().find(|s| s["referentie"] == r) {
            return (StatusCode::OK, Json(s.clone())).into_response();
        }
    }
    if let Some(nr) = b["verzoeknummer"].as_str() {
        if !dso.verzoeken.contains_key(nr) {
            return fout(
                StatusCode::UNPROCESSABLE_ENTITY,
                "Dit verzoeknummer is onbekend.",
            );
        }
    }
    dso.teller += 1;
    let id = format!("sw-{:06}", dso.teller);
    let s = json!({
        "samenwerkingId": id, "naam": naam, "samenwerkDoel": doel, "status": "OPEN",
        "verzoeknummer": b["verzoeknummer"], "referentie": b["referentie"],
        "initiator": { "oin": OIN_GEMEENTE }, "aangemaakt": nu(), "actieverzoeken": [],
    });
    dso.samenwerkingen.insert(id, s.clone());
    (StatusCode::CREATED, Json(s)).into_response()
}
async fn samenwerking(
    State(p): State<Proef>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    match p.dso.lock().unwrap().samenwerkingen.get(&id) {
        Some(s) => Json(s.clone()).into_response(),
        None => fout(StatusCode::NOT_FOUND, "Deze samenwerking is onbekend."),
    }
}
fn notificeer(dso: &mut Dso, a: &Value) {
    let n = dso.notificaties.len() as u64 + 1;
    dso.notificaties.push(json!({
        "volgnummer": n, "eventDatumTijd": nu(), "eventType": "ACTIEVERZOEK_STATUS_GEWIJZIGD",
        "samenwerkingId": a["samenwerkingId"], "actieverzoekId": a["actieverzoekId"], "status": a["status"],
    }));
}
async fn actieverzoek_maken(
    State(p): State<Proef>,
    headers: HeaderMap,
    Path(sw): Path<String>,
    Json(b): Json<Value>,
) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    let oin = b["ontvanger"]["oin"].as_str().unwrap_or("");
    let Some(naam) = partner(oin) else {
        return fout(
            StatusCode::UNPROCESSABLE_ENTITY,
            "Deze ontvanger (OIN) is geen deelnemer van het stelsel.",
        );
    };
    let Some(onderwerp) = b["onderwerp"].as_str() else {
        return fout(
            StatusCode::BAD_REQUEST,
            "Een actieverzoek heeft een onderwerp.",
        );
    };
    if b["toelichting"]
        .as_str()
        .is_some_and(|t| t.chars().count() > MAX_BERICHT)
    {
        return fout(
            StatusCode::BAD_REQUEST,
            "De toelichting is langer dan 512 tekens.",
        );
    }
    let mut dso = p.dso.lock().unwrap();
    let Some(s) = dso.samenwerkingen.get(&sw) else {
        return fout(StatusCode::NOT_FOUND, "Deze samenwerking is onbekend.");
    };
    if s["status"] != "OPEN" {
        return fout(StatusCode::CONFLICT, "Deze samenwerking is gesloten.");
    }
    if let Some(r) = b["referentie"].as_str() {
        if let Some(a) = dso.actieverzoeken.values().find(|a| a["referentie"] == r) {
            return (StatusCode::OK, Json(a.clone())).into_response();
        }
    }
    dso.teller += 1;
    let id = format!("av-{:06}", dso.teller);
    let a = json!({
        "actieverzoekId": id, "samenwerkingId": sw, "status": "OPEN", "onderwerp": onderwerp,
        "productId": b["productId"], "referentie": b["referentie"], "uiterlijkeReactiedatum": b["uiterlijkeReactiedatum"],
        "zender": { "oin": OIN_GEMEENTE }, "ontvanger": { "oin": oin, "naam": naam },
        "berichten": b["toelichting"].as_str().map(|t| vec![json!({ "afzender": OIN_GEMEENTE, "tekst": t, "tijdstip": nu() })]).unwrap_or_default(),
        "documenten": [], "aangemaakt": nu(),
    });
    dso.actieverzoeken.insert(id.clone(), a.clone());
    if let Some(l) = dso
        .samenwerkingen
        .get_mut(&sw)
        .and_then(|s| s["actieverzoeken"].as_array_mut())
    {
        l.push(json!(id));
    }
    notificeer(&mut dso, &a);
    (StatusCode::CREATED, Json(a)).into_response()
}
async fn actieverzoek(
    State(p): State<Proef>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    match p.dso.lock().unwrap().actieverzoeken.get(&id) {
        Some(a) => Json(a.clone()).into_response(),
        None => fout(StatusCode::NOT_FOUND, "Dit actieverzoek is onbekend."),
    }
}
/// Which status may follow which, and for whom (`gemeente` is the zender).
fn mag(van: &str, naar: &str, gemeente: bool) -> bool {
    match (van, naar) {
        ("GEREEDGEMELD", "GEREED") => gemeente,
        ("OPEN" | "IN_BEHANDELING", "INGETROKKEN") => gemeente,
        ("OPEN", "IN_BEHANDELING") => !gemeente,
        ("OPEN" | "IN_BEHANDELING", "GEREEDGEMELD" | "GEWEIGERD") => !gemeente,
        _ => false,
    }
}
fn zet_status(dso: &mut Dso, id: &str, naar: &str, gemeente: bool) -> Result<Value, Response> {
    let Some(a) = dso.actieverzoeken.get_mut(id) else {
        return Err(fout(StatusCode::NOT_FOUND, "Dit actieverzoek is onbekend."));
    };
    let van = a["status"].as_str().unwrap_or("").to_string();
    if !mag(&van, naar, gemeente) {
        return Err(fout(
            StatusCode::CONFLICT,
            &format!("Van {van} naar {naar} kan niet (of niet door u)."),
        ));
    }
    a["status"] = json!(naar);
    a["gewijzigd"] = json!(nu());
    let a = a.clone();
    notificeer(dso, &a);
    Ok(a)
}
async fn actieverzoek_wijzigen(
    State(p): State<Proef>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(b): Json<Value>,
) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    let naar = b["status"].as_str().unwrap_or("");
    match zet_status(&mut p.dso.lock().unwrap(), &id, naar, true) {
        Ok(a) => Json(a).into_response(),
        Err(r) => r,
    }
}
fn voeg_bericht(dso: &mut Dso, id: &str, afzender: &str, tekst: &str) -> Result<(), Response> {
    if tekst.is_empty() || tekst.chars().count() > MAX_BERICHT {
        return Err(fout(
            StatusCode::BAD_REQUEST,
            "Een bericht is 1 tot 512 tekens.",
        ));
    }
    let Some(a) = dso.actieverzoeken.get_mut(id) else {
        return Err(fout(StatusCode::NOT_FOUND, "Dit actieverzoek is onbekend."));
    };
    if let Some(l) = a["berichten"].as_array_mut() {
        l.push(json!({ "afzender": afzender, "tekst": tekst, "tijdstip": nu() }));
    }
    Ok(())
}
async fn bericht_gemeente(
    State(p): State<Proef>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(b): Json<Value>,
) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    let tekst = b["tekst"].as_str().unwrap_or("");
    match voeg_bericht(&mut p.dso.lock().unwrap(), &id, OIN_GEMEENTE, tekst) {
        Ok(()) => StatusCode::CREATED.into_response(),
        Err(r) => r,
    }
}
#[derive(serde::Deserialize)]
struct Vanaf {
    vanaf: Option<u64>,
}
/// Notificaties after a volgnummer. The real SWF filters on `eventDatumTijd`; a
/// volgnummer cannot skip two events in the same millisecond.
async fn notificaties(
    State(p): State<Proef>,
    headers: HeaderMap,
    Query(q): Query<Vanaf>,
) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    let vanaf = q.vanaf.unwrap_or(0);
    let dso = p.dso.lock().unwrap();
    let l: Vec<&Value> = dso
        .notificaties
        .iter()
        .filter(|n| n["volgnummer"].as_u64().unwrap_or(0) > vanaf)
        .collect();
    Json(json!({ "notificaties": l })).into_response()
}

// ---------- DROP ----------

async fn kennisgeving_maken(
    State(p): State<Proef>,
    headers: HeaderMap,
    Json(b): Json<Value>,
) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    let soort = b["soort"].as_str().unwrap_or("");
    if ![
        "kennisgeving-aanvraag",
        "kennisgeving-besluit",
        "ontwerpbesluit",
    ]
    .contains(&soort)
    {
        return fout(
            StatusCode::BAD_REQUEST,
            "soort is kennisgeving-aanvraag, kennisgeving-besluit of ontwerpbesluit.",
        );
    }
    let (Some(titel), Some(tekst)) = (b["titel"].as_str(), b["tekst"].as_str()) else {
        return fout(
            StatusCode::BAD_REQUEST,
            "Een kennisgeving heeft een titel en een tekst.",
        );
    };
    let mut dso = p.dso.lock().unwrap();
    if let Some(r) = b["referentie"].as_str() {
        if let Some(k) = dso.kennisgevingen.values().find(|k| k["referentie"] == r) {
            return (StatusCode::OK, Json(k.clone())).into_response();
        }
    }
    dso.teller += 1;
    let id = format!("gmb-2027-{:06}", dso.teller);
    let k = json!({
        "id": id, "soort": soort, "titel": titel, "tekst": tekst, "referentie": b["referentie"],
        "locatie": b["locatie"], "status": "aangeleverd", "aangeleverd": nu(),
        "url": format!("https://zoek.officielebekendmakingen.nl/{id}.html"),
    });
    dso.kennisgevingen.insert(id, k.clone());
    (StatusCode::CREATED, Json(k)).into_response()
}
async fn kennisgeving(
    State(p): State<Proef>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    if let Err(r) = toegang(&p, &headers) {
        return r;
    }
    match p.dso.lock().unwrap().kennisgevingen.get(&id) {
        Some(k) => Json(k.clone()).into_response(),
        None => fout(StatusCode::NOT_FOUND, "Deze kennisgeving is onbekend."),
    }
}

// ---------- proef: the initiatiefnemer and the ketenpartner ----------

/// Store a document and give it as it appears in a verzoek.
fn bewaar(dso: &mut Dso, nr: &str, b: &Value) -> Value {
    dso.teller += 1;
    let id = b["documentId"]
        .as_str()
        .map(String::from)
        .unwrap_or_else(|| format!("{nr}-doc-{}", dso.teller));
    let soort = b["mediatype"]
        .as_str()
        .unwrap_or("application/pdf")
        .to_string();
    let inhoud = b["inhoud"].as_str().unwrap_or("").as_bytes().to_vec();
    let h = hash(&inhoud);
    dso.documenten.insert(id.clone(), (soort.clone(), inhoud));
    json!({ "documentId": id, "bestandsnaam": b["bestandsnaam"], "documenttype": b["documenttype"],
        "mediatype": soort, "hash": h, "vertrouwelijk": b["vertrouwelijk"].as_bool().unwrap_or(false) })
}

/// The initiatiefnemer files (`soort` indienen), supplements (aanvullen: only what
/// changes, plus `verwijderd`) or withdraws (intrekken) a verzoek. The DSO keeps every
/// version whole and sends the gemeente a triggerbericht.
async fn proef_verzoek(State(p): State<Proef>, Json(b): Json<Value>) -> Response {
    let soort = b["soort"].as_str().unwrap_or("indienen").to_string();
    let triggerbericht = {
        let mut dso = p.dso.lock().unwrap();
        let versie = match soort.as_str() {
            "indienen" => {
                let nr = b["verzoeknummer"]
                    .as_str()
                    .map(String::from)
                    .unwrap_or_else(|| {
                        format!(
                            "{}",
                            2_000_000 + dso.verzoeken.len() as u64 * 7919 % 999_999
                        )
                    });
                if dso.verzoeken.contains_key(&nr) {
                    return fout(StatusCode::CONFLICT, "Dit verzoeknummer bestaat al.");
                }
                let mut v = b.clone();
                let bijlagen: Vec<Value> = b["bijlagen"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|x| bewaar(&mut dso, &nr, x))
                    .collect();
                v["bijlagen"] = json!(bijlagen);
                v["verzoeknummer"] = json!(nr);
                v["versie"] = json!(1);
                v["soort"] = json!("indienen");
                v["indieningsdatum"] = json!(nu());
                v["bevoegdGezag"] = json!({ "oin": OIN_GEMEENTE, "naam": "Gemeente Demodam" });
                dso.verzoeken.insert(nr.clone(), vec![v.clone()]);
                dso.werkmap.insert(nr);
                v
            }
            "aanvullen" | "intrekken" => {
                let Some(nr) = b["verzoeknummer"].as_str().map(String::from) else {
                    return fout(StatusCode::BAD_REQUEST, "Welk verzoeknummer?");
                };
                let Some(vorige) = dso.verzoeken.get(&nr).and_then(|l| l.last()).cloned() else {
                    return fout(StatusCode::NOT_FOUND, "Dit verzoeknummer is onbekend.");
                };
                if vorige["soort"] == "intrekken" {
                    return fout(StatusCode::CONFLICT, "Dit verzoek is ingetrokken.");
                }
                let mut v = vorige.clone();
                if soort == "aanvullen" {
                    for (k, w) in b.as_object().unwrap() {
                        if !["soort", "verzoeknummer", "bijlagen", "verwijderd"]
                            .contains(&k.as_str())
                        {
                            v[k] = w.clone();
                        }
                    }
                    let weg: Vec<&str> = b["verwijderd"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(|x| x.as_str())
                        .collect();
                    let mut bijlagen: Vec<Value> =
                        vorige["bijlagen"].as_array().cloned().unwrap_or_default();
                    bijlagen.retain(|x| !weg.contains(&x["documentId"].as_str().unwrap_or("")));
                    for x in b["bijlagen"].as_array().into_iter().flatten() {
                        let nieuw = bewaar(&mut dso, &nr, x);
                        match bijlagen
                            .iter_mut()
                            .find(|y| y["documentId"] == nieuw["documentId"])
                        {
                            Some(y) => *y = nieuw,
                            None => bijlagen.push(nieuw),
                        }
                    }
                    v["bijlagen"] = json!(bijlagen);
                }
                let versies = dso.verzoeken.get_mut(&nr).unwrap();
                v["versie"] = json!(versies.len() + 1);
                v["soort"] = json!(soort);
                v["indieningsdatum"] = json!(nu());
                versies.push(v.clone());
                v
            }
            _ => {
                return fout(
                    StatusCode::BAD_REQUEST,
                    "soort is indienen, aanvullen of intrekken.",
                )
            }
        };
        json!({ "verzoeknummer": versie["verzoeknummer"], "versie": versie["versie"], "soort": soort,
            "bevoegdGezag": { "oin": OIN_GEMEENTE }, "tijdstip": nu() })
    };
    let afgeleverd = lever(&p, &triggerbericht).await;
    if !afgeleverd {
        p.dso
            .lock()
            .unwrap()
            .onafgeleverd
            .push(triggerbericht.clone());
    }
    (
        StatusCode::CREATED,
        Json(json!({ "triggerbericht": triggerbericht, "afgeleverd": afgeleverd })),
    )
        .into_response()
}
async fn lever(p: &Proef, t: &Value) -> bool {
    let Some((url, sleutel)) = &p.afleveren else {
        return false;
    };
    match reqwest::Client::new()
        .post(url)
        .header("x-api-key", sleutel)
        .json(t)
        .send()
        .await
    {
        Ok(r) => r.status().is_success(),
        Err(_) => false,
    }
}
/// Deliver what did not arrive before, as the DSO retries.
async fn proef_afleveren(State(p): State<Proef>) -> Response {
    let wachtend = std::mem::take(&mut p.dso.lock().unwrap().onafgeleverd);
    let mut gelukt = 0;
    for t in wachtend {
        if lever(&p, &t).await {
            gelukt += 1;
        } else {
            p.dso.lock().unwrap().onafgeleverd.push(t);
        }
    }
    Json(json!({ "afgeleverd": gelukt, "wachtend": p.dso.lock().unwrap().onafgeleverd.len() }))
        .into_response()
}
async fn proef_werkmap(State(p): State<Proef>) -> Response {
    Json(json!(p.dso.lock().unwrap().werkmap)).into_response()
}
async fn proef_doorgestuurd(State(p): State<Proef>) -> Response {
    Json(json!(p.dso.lock().unwrap().doorgestuurd)).into_response()
}
/// The ketenpartner takes up (`in-behandeling`), answers (`gereedmelden`, with a bericht
/// and documents) or refuses (`weigeren`) an actieverzoek.
async fn proef_partner(
    State(p): State<Proef>,
    Path((id, wat)): Path<(String, String)>,
    Json(b): Json<Value>,
) -> Response {
    let naar = match wat.as_str() {
        "in-behandeling" => "IN_BEHANDELING",
        "gereedmelden" => "GEREEDGEMELD",
        "weigeren" => "GEWEIGERD",
        _ => {
            return fout(
                StatusCode::NOT_FOUND,
                "in-behandeling, gereedmelden of weigeren.",
            )
        }
    };
    let mut dso = p.dso.lock().unwrap();
    let Some(oin) = dso
        .actieverzoeken
        .get(&id)
        .and_then(|a| a["ontvanger"]["oin"].as_str())
        .map(String::from)
    else {
        return fout(StatusCode::NOT_FOUND, "Dit actieverzoek is onbekend.");
    };
    if let Some(t) = b["bericht"].as_str() {
        if let Err(r) = voeg_bericht(&mut dso, &id, &oin, t) {
            return r;
        }
    }
    let docs: Vec<Value> = b["documenten"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|d| bewaar(&mut dso, &id, d))
        .collect();
    if let Some(l) = dso
        .actieverzoeken
        .get_mut(&id)
        .and_then(|a| a["documenten"].as_array_mut())
    {
        l.extend(docs);
    }
    match zet_status(&mut dso, &id, naar, false) {
        Ok(a) => Json(a).into_response(),
        Err(r) => r,
    }
}
async fn proef_storing(State(p): State<Proef>, Json(b): Json<Value>) -> Response {
    p.dso.lock().unwrap().storing = b["aan"].as_bool().unwrap_or(false);
    StatusCode::NO_CONTENT.into_response()
}
