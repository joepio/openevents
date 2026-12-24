//! De DSO-koppeling (docs/dso.md): verzoeken uit het Omgevingsloket, samenwerken met
//! ketenpartners en kennisgevingen via DROP, tussen het DSO-LV en de module
//! omgevingsvergunning.
//!
//! Binnen: het DSO-LV meldt met een triggerbericht dat er een verzoek is (indienen,
//! aanvullen, intrekken). De koppeling haalt het verzoek op, vertaalt de activiteiten
//! naar die van de gemeente, haalt alleen de documenten op die nieuw of gewijzigd zijn
//! (op hash) en doet de handeling als het Omgevingsloket (rol `dso`). Antwoorden van
//! ketenpartners komen als notificaties uit de samenwerkfunctionaliteit, die de
//! koppeling ophaalt.
//!
//! Buiten: wat de module vastlegt en naar buiten moet (een extern advies, een
//! publicatie, een verzoek dat naar een ander bevoegd gezag gaat) staat als stand in het
//! register. De koppeling zoekt wat nog niet is verstuurd, verstuurt het en legt de
//! bevestiging vast met een handeling. Zo is het register de wachtrij: na een storing
//! gaat het vanzelf verder, en het DSO-LV maakt niets dubbel (referentie).
//!
//! Elk bericht staat als `openevents.koppelbericht` in het register, met status en
//! reden; functioneel beheer ziet ze via `/query` en verwerkt een uitgevallen bericht
//! opnieuw met `POST /dso/berichten/{id}/opnieuw`. De inhoud van een verzoek
//! (persoonsgegevens) staat daar niet in, alleen het triggerbericht.

use std::collections::HashMap;
use std::time::Duration;

use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use base64::Engine;
use chrono::{SecondsFormat, Utc};
use openevents_core::{Actor, QueryRequest};
use serde_json::{json, Value};
use tokio::sync::Mutex;

use crate::{actor, modules, problem, writer, AppState};

const AFHANDELEN: &str = "/afhandelen/v1";
const SAMENWERKEN: &str = "/samenwerken/v5";
const DROP: &str = "/drop/v1";
const OV: &str = "nl.vng.omgevingsvergunning.";
/// Largest document that is fetched, as for an upload.
const MAX_BYTES: usize = crate::bijlagen::MAX_BYTES;
/// The default mapping, for the fictional DSO-LV.
const KOPPELING: &str = include_str!("dso-koppeling.json");

pub struct Dso {
    url: String,
    sleutel: String,
    /// The key the DSO-LV (or its Digikoppeling-adapter) gives with a triggerbericht.
    inkomend: String,
    activiteiten: Vec<(String, String)>,
    verzoektypen: HashMap<String, String>,
    partners: HashMap<String, (String, String)>,
    http: reqwest::Client,
    /// Last notificatie handled. In memory: after a restart everything is read again,
    /// and handling twice does nothing.
    cursor: Mutex<u64>,
    /// One synchronisation at a time.
    bezig: Mutex<()>,
    laatste: std::sync::Mutex<Value>,
}

fn wij() -> Actor {
    Actor {
        id: "urn:dso:omgevingsloket".into(),
        claims: json!({ "rol": "dso" }),
        admin: false,
    }
}
fn systeem() -> Actor {
    Actor {
        id: "urn:openevents:dso".into(),
        claims: json!({ "rol": "systeem" }),
        admin: false,
    }
}
fn nu() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}
fn s(v: &Value) -> String {
    match v {
        Value::String(x) => x.clone(),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}
fn hash(inhoud: &[u8]) -> String {
    let d = ring::digest::digest(&ring::digest::SHA256, inhoud);
    format!(
        "sha256-{}",
        base64::engine::general_purpose::STANDARD.encode(d.as_ref())
    )
}
/// The oordeel in a ketenpartner's answer. A bericht has no field for it, so read it
/// from the text; if it is not clear, a behandelaar reads it (`zie-toelichting`).
pub fn oordeel(tekst: &str) -> &'static str {
    let t = tekst.to_lowercase();
    let met_voorwaarden = ["voorwaarde", "mits", "voorschrift"]
        .iter()
        .any(|w| t.contains(w));
    let negatief = ["negatief", "niet akkoord", "bezwaar tegen", "afwijzen"]
        .iter()
        .any(|w| t.contains(w));
    let positief = ["positief", "akkoord", "geen bezwaar"]
        .iter()
        .any(|w| t.contains(w));
    if t.contains("geen bezwaar") && !negatief {
        return if met_voorwaarden {
            "positief-met-voorwaarden"
        } else {
            "positief"
        };
    }
    match (negatief, positief, met_voorwaarden) {
        (true, false, _) => "negatief",
        (false, true, true) => "positief-met-voorwaarden",
        (false, true, false) => "positief",
        _ => "zie-toelichting",
    }
}

/// What came of handling one bericht.
#[derive(Default)]
struct Uitkomst {
    zaak: Option<String>,
    documenten: usize,
}

impl Dso {
    pub fn new(url: &str, sleutel: &str, inkomend: &str, koppeling: Value) -> Result<Dso, String> {
        let activiteiten = koppeling["activiteiten"]
            .as_array()
            .ok_or("koppeling: activiteiten ontbreekt")?
            .iter()
            .map(|a| (s(&a["naam"]), s(&a["activiteit"])))
            .collect();
        let verzoektypen = koppeling["verzoektypen"]
            .as_object()
            .map(|o| o.iter().map(|(k, v)| (k.clone(), s(v))).collect())
            .unwrap_or_default();
        let partners = koppeling["ketenpartners"]
            .as_object()
            .map(|o| {
                o.iter()
                    .map(|(k, v)| (k.clone(), (s(&v["oin"]), s(&v["naam"]))))
                    .collect()
            })
            .unwrap_or_default();
        if inkomend.is_empty() {
            return Err("OPENEVENTS_DSO_TRIGGER_KEY ontbreekt: zonder sleutel kan iedereen verzoeken melden".into());
        }
        Ok(Dso {
            url: url.trim_end_matches('/').into(),
            sleutel: sleutel.into(),
            inkomend: inkomend.into(),
            activiteiten,
            verzoektypen,
            partners,
            http: reqwest::Client::builder()
                .timeout(Duration::from_secs(20))
                .build()
                .expect("http client"),
            cursor: Mutex::new(0),
            bezig: Mutex::new(()),
            laatste: std::sync::Mutex::new(Value::Null),
        })
    }

    /// `OPENEVENTS_DSO_URL`, `OPENEVENTS_DSO_API_KEY`, `OPENEVENTS_DSO_TRIGGER_KEY`, and
    /// optionally `OPENEVENTS_DSO_KOPPELING` (a file like crates/openevents-server/src/dso-koppeling.json).
    pub fn from_env() -> Option<Result<Dso, String>> {
        let env = |k: &str| std::env::var(k).ok().filter(|s| !s.is_empty());
        let url = env("OPENEVENTS_DSO_URL")?;
        Some((|| {
            let koppeling = match env("OPENEVENTS_DSO_KOPPELING") {
                Some(p) => std::fs::read_to_string(&p).map_err(|e| format!("{p}: {e}"))?,
                None => KOPPELING.to_string(),
            };
            let koppeling =
                serde_json::from_str(&koppeling).map_err(|e| format!("koppeling: {e}"))?;
            Dso::new(
                &url,
                &env("OPENEVENTS_DSO_API_KEY").unwrap_or_default(),
                &env("OPENEVENTS_DSO_TRIGGER_KEY").unwrap_or_default(),
                koppeling,
            )
        })())
    }

    async fn vraag(
        &self,
        method: reqwest::Method,
        pad: &str,
        body: Option<Value>,
    ) -> Result<Value, String> {
        let mut r = self
            .http
            .request(method, format!("{}{pad}", self.url))
            .header("x-api-key", &self.sleutel);
        if let Some(b) = body {
            r = r.json(&b);
        }
        let r = r
            .send()
            .await
            .map_err(|e| format!("DSO-LV niet bereikbaar: {e}"))?;
        let status = r.status();
        let v: Value = r.json().await.unwrap_or(Value::Null);
        if !status.is_success() {
            return Err(format!(
                "DSO-LV gaf {status}: {}",
                v["detail"].as_str().unwrap_or("geen toelichting")
            ));
        }
        Ok(v)
    }
    async fn haal(&self, pad: &str) -> Result<Value, String> {
        self.vraag(reqwest::Method::GET, pad, None).await
    }
    async fn stuur(&self, pad: &str, body: Value) -> Result<Value, String> {
        self.vraag(reqwest::Method::POST, pad, Some(body)).await
    }
    /// Fetch a document, check it against its hash and store it as a bijlage.
    async fn document(
        &self,
        state: &AppState,
        pad: &str,
        verwacht: Option<&str>,
    ) -> Result<String, String> {
        let r = self
            .http
            .get(format!("{}{pad}", self.url))
            .header("x-api-key", &self.sleutel)
            .send()
            .await
            .map_err(|e| format!("DSO-LV niet bereikbaar: {e}"))?;
        if !r.status().is_success() {
            return Err(format!("document {pad}: DSO-LV gaf {}", r.status()));
        }
        let soort = r
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("application/octet-stream")
            .to_string();
        let inhoud = r
            .bytes()
            .await
            .map_err(|e| format!("document {pad}: {e}"))?;
        if inhoud.len() > MAX_BYTES {
            return Err(format!("document {pad} is groter dan 10 MB"));
        }
        if let Some(h) = verwacht.filter(|h| !h.is_empty()) {
            if hash(&inhoud) != h {
                return Err(format!("document {pad} komt niet overeen met zijn hash"));
            }
        }
        match crate::bijlagen::bewaar(state, &wij(), &soort, &inhoud).await {
            Ok((url, _)) => Ok(url),
            Err(_) => Err(format!(
                "document {pad} ({soort}) kan niet als bijlage worden bewaard"
            )),
        }
    }
}

// ---------- the register as seen by the koppeling ----------

fn zoek(state: &AppState, soort: &str, filter: &str) -> Vec<Value> {
    let req: QueryRequest =
        serde_json::from_value(json!({ "type": soort, "filter": filter, "page_size": 1000 }))
            .expect("query");
    state
        .register
        .query(&systeem(), &req)
        .ok()
        .and_then(|v| v["results"].as_array().cloned())
        .unwrap_or_default()
}
fn stand(state: &AppState, subject: &str) -> Option<Value> {
    state
        .register
        .load_record(subject)
        .ok()
        .flatten()
        .filter(|r| !r.deleted)
        .map(|r| r.state)
}
fn quote(x: &str) -> String {
    x.replace('\'', "''")
}

/// A handeling as the Omgevingsloket. A refusal comes back as its reason.
async fn doe(state: &AppState, soort: &str, subject: &str, data: Value) -> Result<(), String> {
    let ev = json!({
        "specversion": "1.0", "id": uuid::Uuid::now_v7().to_string(), "source": "urn:dso:omgevingsloket",
        "type": format!("{OV}{soort}"), "subject": subject, "data": data,
    });
    match modules::submit(state, &wij(), ev, Utc::now()).await {
        Ok(_) => Ok(()),
        Err(e) => {
            let r = e.into_response();
            let status = r.status();
            let b = axum::body::to_bytes(r.into_body(), 64 * 1024)
                .await
                .unwrap_or_default();
            let v: Value = serde_json::from_slice(&b).unwrap_or(Value::Null);
            Err(format!(
                "{soort} geweigerd ({}): {}",
                status.as_u16(),
                v["detail"].as_str().unwrap_or("geen reden")
            ))
        }
    }
}

async fn log(state: &AppState, stap: &str, id: &str, commit: Value) -> Result<(), String> {
    let event = json!({
        "specversion": "1.0", "id": uuid::Uuid::now_v7().to_string(), "source": "urn:openevents:dso",
        "type": format!("openevents.koppelbericht.{stap}"), "subject": id, "data": { "commits": [commit] },
    });
    state
        .register
        .submit_with(&systeem(), event, &["openevents.basis".to_string()])
        .await
        .map(|_| ())
        .map_err(|e| format!("koppelbericht niet vastgelegd: {e:?}"))
}
/// Note a bericht before it is handled: create it, or count one more attempt.
async fn noteer(
    state: &AppState,
    id: &str,
    richting: &str,
    soort: &str,
    sleutel: &str,
    bericht: Value,
) -> Result<(), String> {
    match stand(state, id) {
        Some(b) => {
            let n = b["pogingen"].as_i64().unwrap_or(1) + 1;
            log(state, "ontvangen", id, json!({ "resourceId": id, "type": "openevents.koppelbericht",
                "patch": { "status": "ontvangen", "pogingen": n } })).await
        }
        None => {
            log(state, "ontvangen", id, json!({ "resourceId": id, "type": "openevents.koppelbericht", "resourceData": {
                "koppeling": "dso", "richting": richting, "soort": soort, "sleutel": sleutel, "bericht": bericht,
                "status": "ontvangen", "pogingen": 1, "ontvangen": nu() } })).await
        }
    }
}
async fn sluit(state: &AppState, id: &str, uitkomst: &Result<Uitkomst, String>) {
    let (stap, patch) = match uitkomst {
        Ok(u) => (
            "verwerkt",
            json!({ "status": "verwerkt", "verwerkt": nu(), "reden": null,
            "zaak": u.zaak, "documenten": u.documenten }),
        ),
        Err(r) => ("mislukt", json!({ "status": "fout", "reden": r })),
    };
    if let Err(e) = log(
        state,
        stap,
        id,
        json!({ "resourceId": id, "type": "openevents.koppelbericht", "patch": patch }),
    )
    .await
    {
        tracing::error!("DSO: {e}");
    }
    if let Err(r) = uitkomst {
        tracing::warn!("DSO: {id}: {r}");
    }
}

// ---------- binnen: verzoeken ----------

impl Dso {
    /// The handeling's data from a verzoek. Documents that the zaak already has with the
    /// same hash are not fetched again.
    async fn aanvraag(
        &self,
        state: &AppState,
        v: &Value,
        huidig: Option<&Value>,
    ) -> Result<(Value, usize), String> {
        let mut activiteiten: Vec<String> = vec![];
        for a in v["activiteiten"].as_array().into_iter().flatten() {
            let naam = s(&a["naam"]);
            let Some((_, eigen)) = self.activiteiten.iter().find(|(n, _)| *n == naam) else {
                return Err(format!(
                    "Activiteit \"{naam}\" is niet gekoppeld aan een activiteit van de gemeente. Neem haar op in de koppeling en verwerk het bericht opnieuw."
                ));
            };
            if !activiteiten.contains(eigen) {
                activiteiten.push(eigen.clone());
            }
        }
        if activiteiten.is_empty() {
            return Err("Het verzoek heeft geen activiteiten.".into());
        }
        let type_verzoek = s(&v["typeVerzoek"]);
        let Some(verzoektype) = self.verzoektypen.get(&type_verzoek) else {
            return Err(format!(
                "Soort verzoek \"{type_verzoek}\" is niet gekoppeld."
            ));
        };
        let a = &v["locatie"]["adres"];
        let adres = format!(
            "{} {}{}{}, {}",
            s(&a["straat"]),
            s(&a["huisnummer"]),
            s(&a["huisletter"]),
            a["toevoeging"]
                .as_str()
                .map(|t| format!("-{t}"))
                .unwrap_or_default(),
            s(&a["woonplaats"])
        );
        let filter = format!(
            "postcode = '{}' AND huisnummer = '{}'",
            quote(&s(&a["postcode"]).replace(' ', "")),
            quote(&s(&a["huisnummer"]))
        );
        let nummeraanduiding = zoek(state, "nl.vng.basisregistraties.adres", &filter)
            .first()
            .and_then(|r| r["_meta"]["subject"].as_str().map(String::from));

        let bekend: Vec<Value> = huidig
            .and_then(|h| h["bijlagen"].as_array().cloned())
            .unwrap_or_default();
        let mut opgehaald = 0;
        let mut bijlagen = vec![];
        for b in v["bijlagen"].as_array().into_iter().flatten() {
            let id = s(&b["documentId"]);
            let h = s(&b["hash"]);
            let al = bekend
                .iter()
                .find(|x| x["id"] == id && x["hash"] == h && x["inhoud"].is_string());
            let inhoud = match al {
                Some(x) => s(&x["inhoud"]),
                None => {
                    opgehaald += 1;
                    self.document(state, &format!("{AFHANDELEN}/documenten/{id}"), Some(&h))
                        .await?
                }
            };
            bijlagen.push(json!({ "id": id, "naam": b["bestandsnaam"], "documenttype": b["documenttype"],
                "hash": h, "openbaar": !b["vertrouwelijk"].as_bool().unwrap_or(false), "inhoud": inhoud }));
        }
        let mut d = json!({
            "verzoeknummer": v["verzoeknummer"], "verzoektype": verzoektype,
            "namens": v["aanvrager"]["identificatie"], "activiteiten": activiteiten,
            "omschrijving": v["projectomschrijving"], "adres": adres, "bijlagen": bijlagen,
            "vragenboom": v["vragen"].as_array().cloned().unwrap_or_default(),
        });
        if let Some(n) = nummeraanduiding {
            d["nummeraanduiding"] = json!(n);
        }
        if let Some(k) = v["bouwkosten"].as_i64() {
            d["bouwkosten"] = json!(k);
        }
        Ok((d, opgehaald))
    }

    fn zaak_van(&self, state: &AppState, nr: &str) -> Result<(String, Value), String> {
        zoek(
            state,
            &format!("{OV}aanvraag"),
            &format!("verzoeknummer = '{}'", quote(nr)),
        )
        .into_iter()
        .next()
        .map(|r| (s(&r["_meta"]["subject"]), r))
        .ok_or_else(|| format!("Er is geen zaak bij verzoek {nr}; is het indienen verwerkt?"))
    }

    async fn verzoek(&self, state: &AppState, t: &Value) -> Result<Uitkomst, String> {
        let nr = s(&t["verzoeknummer"]);
        let versie = t["versie"].as_u64().unwrap_or(0);
        let v = self
            .haal(&format!("{AFHANDELEN}/verzoeken/{nr}?versie={versie}"))
            .await?;
        match t["soort"].as_str().unwrap_or("") {
            "indienen" => {
                let zaak = format!("urn:ov:{nr}");
                let (d, n) = self.aanvraag(state, &v, None).await?;
                doe(state, "aanvraag.ingediend", &zaak, d).await?;
                // Opgepakt: uit de werkmap. Lukt dat niet, dan staat het er nog; dat is
                // geen reden om de zaak niet te hebben.
                if let Err(e) = self
                    .vraag(
                        reqwest::Method::DELETE,
                        &format!("{AFHANDELEN}/verzoeken/{nr}/werkmap"),
                        None,
                    )
                    .await
                {
                    tracing::warn!("DSO: {nr} uit werkmap: {e}");
                }
                Ok(Uitkomst {
                    zaak: Some(zaak),
                    documenten: n,
                })
            }
            "aanvullen" => {
                let (zaak, huidig) = self.zaak_van(state, &nr)?;
                let (d, n) = self.aanvraag(state, &v, Some(&huidig)).await?;
                let mut data = json!({ "verzoeknummer": nr, "bijlagen": d["bijlagen"],
                    "omschrijving": d["omschrijving"], "activiteiten": d["activiteiten"] });
                if let Some(k) = d.get("bouwkosten") {
                    data["bouwkosten"] = k.clone();
                }
                if let Some(t) = v["toelichtingAanvulling"].as_str() {
                    data["toelichting"] = json!(t);
                }
                doe(state, "aanvraag.dso-aangevuld", &zaak, data).await?;
                Ok(Uitkomst {
                    zaak: Some(zaak),
                    documenten: n,
                })
            }
            "intrekken" => {
                let (zaak, _) = self.zaak_van(state, &nr)?;
                doe(state, "aanvraag.ingetrokken", &zaak, json!({})).await?;
                Ok(Uitkomst {
                    zaak: Some(zaak),
                    documenten: 0,
                })
            }
            x => Err(format!("Onbekende soort triggerbericht: {x}")),
        }
    }
}

/// `POST /dso/verzoeknotificatie`: a triggerbericht. Every bericht is noted first; the
/// answer says whether it was handled. The same bericht twice is handled once.
async fn verzoeknotificatie(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(t): Json<Value>,
) -> Response {
    let Some(dso) = state.dso.clone() else {
        return problem(
            StatusCode::NOT_FOUND,
            "Not Found",
            "Er is geen DSO-koppeling.",
            None,
        );
    };
    if headers.get("x-api-key").and_then(|v| v.to_str().ok()) != Some(dso.inkomend.as_str()) {
        return problem(
            StatusCode::UNAUTHORIZED,
            "Unauthorized",
            "Geen of een verkeerde x-api-key.",
            None,
        );
    }
    let nr = s(&t["verzoeknummer"]);
    let (Some(versie), Some(soort)) = (t["versie"].as_u64(), t["soort"].as_str()) else {
        return problem(
            StatusCode::BAD_REQUEST,
            "Bad Request",
            "Een triggerbericht heeft verzoeknummer, versie en soort.",
            None,
        );
    };
    if nr.is_empty() || !nr.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return problem(
            StatusCode::BAD_REQUEST,
            "Bad Request",
            "Ongeldig verzoeknummer.",
            None,
        );
    }
    let id = format!("urn:dso:bericht:in:{nr}:{versie}");
    if stand(&state, &id).is_some_and(|b| b["status"] == "verwerkt") {
        return Json(json!({ "bericht": id, "status": "verwerkt", "al": true })).into_response();
    }
    let bericht =
        json!({ "verzoeknummer": nr, "versie": versie, "soort": soort, "tijdstip": t["tijdstip"] });
    if let Err(e) = noteer(
        &state,
        &id,
        "in",
        "verzoeknotificatie",
        &format!("{nr} versie {versie}"),
        bericht,
    )
    .await
    {
        tracing::error!("DSO: {e}");
        return problem(
            StatusCode::SERVICE_UNAVAILABLE,
            "Service Unavailable",
            "Het bericht kan niet worden vastgelegd; stuur het later opnieuw.",
            None,
        );
    }
    let uitkomst = dso.verzoek(&state, &t).await;
    sluit(&state, &id, &uitkomst).await;
    match uitkomst {
        Ok(u) => {
            Json(json!({ "bericht": id, "status": "verwerkt", "zaak": u.zaak })).into_response()
        }
        // Received and noted, not handled: functioneel beheer sees it and handles it again.
        Err(r) => (
            StatusCode::ACCEPTED,
            Json(json!({ "bericht": id, "status": "fout", "reden": r })),
        )
            .into_response(),
    }
}

// ---------- samenwerken, DROP en doorsturen: wat nog naar buiten moet ----------

impl Dso {
    async fn actieverzoek(&self, state: &AppState, advies: &Value) -> Result<Uitkomst, String> {
        let id = s(&advies["_meta"]["subject"]);
        let zaak = s(&advies["zaak"]);
        let z = stand(state, &zaak).ok_or_else(|| format!("zaak {zaak} bestaat niet"))?;
        let adviseur = s(&advies["adviseur"]);
        let (oin, naam) = self.partners.get(&adviseur).ok_or_else(|| {
            format!("Ketenpartner \"{adviseur}\" heeft geen OIN in de koppeling.")
        })?;
        let mut sw = json!({ "naam": format!("{} ({})", s(&z["omschrijving"]), s(&z["adres"])),
            "samenwerkDoel": "BEHANDELEN", "referentie": zaak });
        if z["verzoeknummer"].is_string() {
            sw["verzoeknummer"] = z["verzoeknummer"].clone();
        }
        let sw = self
            .stuur(&format!("{SAMENWERKEN}/samenwerkingen"), sw)
            .await?;
        let sw_id = s(&sw["samenwerkingId"]);
        let vraag: String = s(&advies["vraag"]).chars().take(512).collect();
        let mut av = json!({ "ontvanger": { "oin": oin }, "onderwerp": format!("Advies {naam}: {}", s(&z["omschrijving"])),
            "toelichting": vraag, "referentie": id, "productId": format!("advies-{adviseur}") });
        if let Some(t) = z["beslistermijn"]
            .as_str()
            .and_then(|t| chrono::DateTime::parse_from_rfc3339(t).ok())
        {
            av["uiterlijkeReactiedatum"] =
                json!((t - chrono::Duration::days(14)).date_naive().to_string());
        }
        let av = self
            .stuur(
                &format!("{SAMENWERKEN}/samenwerkingen/{sw_id}/actieverzoeken"),
                av,
            )
            .await?;
        doe(state, "advies.actieverzoek-uitgezet", &id,
            json!({ "samenwerking": sw_id, "actieverzoek": av["actieverzoekId"], "ontvanger": oin })).await?;
        Ok(Uitkomst {
            zaak: Some(zaak),
            documenten: 0,
        })
    }

    async fn antwoord(&self, state: &AppState, n: &Value) -> Result<Uitkomst, String> {
        let av_id = s(&n["actieverzoekId"]);
        let Some(advies) = zoek(
            state,
            &format!("{OV}advies"),
            &format!("actieverzoek = '{}'", quote(&av_id)),
        )
        .into_iter()
        .next() else {
            return Err(format!("Actieverzoek {av_id} hoort bij geen adviesvraag."));
        };
        let id = s(&advies["_meta"]["subject"]);
        let zaak = Some(s(&advies["zaak"]));
        let av = self
            .haal(&format!("{SAMENWERKEN}/actieverzoeken/{av_id}"))
            .await?;
        let status = s(&av["status"]);
        if !["GEREEDGEMELD", "GEWEIGERD"].contains(&status.as_str()) {
            return Ok(Uitkomst {
                zaak,
                documenten: 0,
            });
        }
        if advies["status"] == "gevraagd" {
            let ontvanger = &av["ontvanger"]["oin"];
            let tekst = av["berichten"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|b| &b["afzender"] == ontvanger)
                .map(|b| s(&b["tekst"]))
                .collect::<Vec<_>>()
                .join("\n\n");
            let mut documenten = vec![];
            for d in av["documenten"].as_array().into_iter().flatten() {
                documenten.push(
                    self.document(
                        state,
                        &format!("{SAMENWERKEN}/documenten/{}", s(&d["documentId"])),
                        d["hash"].as_str(),
                    )
                    .await?,
                );
            }
            let (advies_, toelichting) = if status == "GEWEIGERD" {
                (
                    "zie-toelichting",
                    format!("De ketenpartner weigerde het actieverzoek. {tekst}"),
                )
            } else {
                (oordeel(&tekst), tekst)
            };
            let n_docs = documenten.len();
            doe(state, "advies.extern-ontvangen", &id,
                json!({ "advies": advies_, "toelichting": toelichting.trim(), "documenten": documenten })).await?;
            if status == "GEREEDGEMELD" {
                self.vraag(
                    reqwest::Method::PATCH,
                    &format!("{SAMENWERKEN}/actieverzoeken/{av_id}"),
                    Some(json!({ "status": "GEREED" })),
                )
                .await?;
            }
            return Ok(Uitkomst {
                zaak,
                documenten: n_docs,
            });
        }
        // Al verwerkt, maar nog niet afgesloten in het DSO-LV.
        if status == "GEREEDGEMELD" {
            self.vraag(
                reqwest::Method::PATCH,
                &format!("{SAMENWERKEN}/actieverzoeken/{av_id}"),
                Some(json!({ "status": "GEREED" })),
            )
            .await?;
        }
        Ok(Uitkomst {
            zaak,
            documenten: 0,
        })
    }

    async fn kennisgeving(&self, state: &AppState, p: &Value) -> Result<Uitkomst, String> {
        let id = s(&p["_meta"]["subject"]);
        let soort = match p["soort"].as_str() {
            Some("aanvraag") => "kennisgeving-aanvraag",
            Some("besluit") => "kennisgeving-besluit",
            x => return Err(format!("soort publicatie {x:?} kan niet naar DROP")),
        };
        let k = self
            .stuur(
                &format!("{DROP}/kennisgevingen"),
                json!({ "soort": soort, "titel": p["titel"], "tekst": p["tekst"],
                "referentie": id, "locatie": { "adres": p["adres"] } }),
            )
            .await?;
        doe(
            state,
            "publicatie.aangeleverd",
            &id,
            json!({ "kennisgeving": k["id"], "bekendmaking": k["url"] }),
        )
        .await?;
        Ok(Uitkomst {
            zaak: Some(s(&p["zaak"])),
            documenten: 0,
        })
    }

    async fn doorsturen(&self, state: &AppState, a: &Value) -> Result<Uitkomst, String> {
        let zaak = s(&a["_meta"]["subject"]);
        let nr = s(&a["verzoeknummer"]);
        self.stuur(
            &format!("{AFHANDELEN}/verzoeken/{nr}/doorsturen"),
            json!({ "oin": a["doorgestuurdNaar"]["oin"], "reden": a["doorgestuurdReden"] }),
        )
        .await?;
        doe(state, "aanvraag.doorsturen-bevestigd", &zaak, json!({})).await?;
        Ok(Uitkomst {
            zaak: Some(zaak),
            documenten: 0,
        })
    }
}

/// One koppelbericht for something that goes out: noted, done, closed.
async fn uit<F>(state: &AppState, soort: &str, subject: &str, zaak: &str, doen: F) -> bool
where
    F: std::future::Future<Output = Result<Uitkomst, String>>,
{
    let id = format!("urn:dso:bericht:uit:{soort}:{subject}");
    if noteer(
        state,
        &id,
        "uit",
        soort,
        subject,
        json!({ "onderwerp": subject, "zaak": zaak }),
    )
    .await
    .is_err()
    {
        return false;
    }
    let u = doen.await;
    let ok = u.is_ok();
    sluit(state, &id, &u).await;
    ok
}

/// Everything that is due: send what is waiting, fetch the notificaties. Returns what it
/// did. Runs every `OPENEVENTS_DSO_INTERVAL` seconds, and in tests by hand.
pub async fn synchroniseer(state: &AppState) -> Value {
    let Some(dso) = state.dso.clone() else {
        return Value::Null;
    };
    let _een = dso.bezig.lock().await;
    let mut verslag = json!({ "actieverzoeken": 0, "antwoorden": 0, "kennisgevingen": 0, "doorgestuurd": 0, "fouten": 0 });
    let mut tel = |k: &str, ok: bool| {
        let k = if ok { k } else { "fouten" };
        verslag[k] = json!(verslag[k].as_u64().unwrap_or(0) + 1);
    };

    for a in zoek(
        state,
        &format!("{OV}advies"),
        "extern = true AND status = 'gevraagd'",
    ) {
        if a["uitgezet"].is_string() {
            continue;
        }
        let ok = uit(
            state,
            "actieverzoek",
            &s(&a["_meta"]["subject"]),
            &s(&a["zaak"]),
            dso.actieverzoek(state, &a),
        )
        .await;
        tel("actieverzoeken", ok);
    }
    for p in zoek(state, &format!("{OV}publicatie"), "status = 'gepubliceerd'") {
        if p["kennisgeving"].is_string() {
            continue;
        }
        let ok = uit(
            state,
            "kennisgeving",
            &s(&p["_meta"]["subject"]),
            &s(&p["zaak"]),
            dso.kennisgeving(state, &p),
        )
        .await;
        tel("kennisgevingen", ok);
    }
    for a in zoek(state, &format!("{OV}aanvraag"), "status = 'doorgestuurd'") {
        if a["doorgestuurdOp"].is_string() {
            continue;
        }
        let z = s(&a["_meta"]["subject"]);
        let ok = uit(state, "doorsturen", &z, &z, dso.doorsturen(state, &a)).await;
        tel("doorgestuurd", ok);
    }

    // Notificaties uit de samenwerkfunctionaliteit. Een fout bij één notificatie houdt de
    // rest niet op: die staat als koppelbericht en wordt opnieuw verwerkt.
    let vanaf = *dso.cursor.lock().await;
    match dso
        .haal(&format!("{SAMENWERKEN}/notificaties?vanaf={vanaf}"))
        .await
    {
        Ok(v) => {
            for n in v["notificaties"].as_array().into_iter().flatten() {
                let volgnummer = n["volgnummer"].as_u64().unwrap_or(0);
                *dso.cursor.lock().await = volgnummer.max(vanaf);
                if !["GEREEDGEMELD", "GEWEIGERD"].contains(&n["status"].as_str().unwrap_or("")) {
                    continue;
                }
                let id = format!(
                    "urn:dso:bericht:in:actieverzoek:{}:{volgnummer}",
                    s(&n["actieverzoekId"])
                );
                if stand(state, &id).is_some_and(|b| b["status"] == "verwerkt") {
                    continue;
                }
                if noteer(
                    state,
                    &id,
                    "in",
                    "actieverzoek-antwoord",
                    &s(&n["actieverzoekId"]),
                    n.clone(),
                )
                .await
                .is_err()
                {
                    continue;
                }
                let u = dso.antwoord(state, n).await;
                tel("antwoorden", u.is_ok());
                sluit(state, &id, &u).await;
            }
            verslag["bereikbaar"] = json!(true);
        }
        Err(e) => {
            tracing::warn!("DSO: notificaties: {e}");
            verslag["bereikbaar"] = json!(false);
            verslag["fout"] = json!(e);
        }
    }
    verslag["tijdstip"] = json!(nu());
    *dso.laatste.lock().unwrap() = verslag.clone();
    verslag
}

pub async fn run(state: AppState, elke: Duration) {
    loop {
        tokio::time::sleep(elke).await;
        synchroniseer(&state).await;
    }
}

// ---------- functioneel beheer ----------

fn beheer(a: &Actor) -> bool {
    a.admin || a.claims["rol"] == "beheerder" || a.claims["team"] == "functioneel-beheer"
}

/// `POST /dso/berichten/{id}/opnieuw`: handle an uitgevallen bericht again.
async fn opnieuw(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    let wie = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    if !beheer(&wie) {
        return problem(
            StatusCode::FORBIDDEN,
            "Forbidden",
            "Alleen functioneel beheer verwerkt berichten opnieuw.",
            None,
        );
    }
    let Some(dso) = state.dso.clone() else {
        return problem(
            StatusCode::NOT_FOUND,
            "Not Found",
            "Er is geen DSO-koppeling.",
            None,
        );
    };
    let Some(b) = stand(&state, &id).filter(|b| b["koppeling"] == "dso") else {
        return problem(
            StatusCode::NOT_FOUND,
            "Not Found",
            "Dit koppelbericht bestaat niet.",
            None,
        );
    };
    if b["status"] != "fout" {
        return problem(
            StatusCode::CONFLICT,
            "Conflict",
            "Alleen een bericht met een fout wordt opnieuw verwerkt.",
            None,
        );
    }
    if let Err(e) = log(
        &state,
        "ontvangen",
        &id,
        json!({ "resourceId": id, "type": "openevents.koppelbericht",
        "patch": { "herverwerktDoor": wie.id } }),
    )
    .await
    {
        return problem(
            StatusCode::SERVICE_UNAVAILABLE,
            "Service Unavailable",
            &e,
            None,
        );
    }
    let uitkomst = match (b["richting"].as_str(), b["soort"].as_str()) {
        (Some("in"), Some("verzoeknotificatie")) => {
            let _ = noteer(&state, &id, "in", "verzoeknotificatie", "", Value::Null).await;
            let u = dso.verzoek(&state, &b["bericht"]).await;
            sluit(&state, &id, &u).await;
            u.map(|_| ())
        }
        (Some("in"), Some("actieverzoek-antwoord")) => {
            let _ = noteer(&state, &id, "in", "actieverzoek-antwoord", "", Value::Null).await;
            let u = dso.antwoord(&state, &b["bericht"]).await;
            sluit(&state, &id, &u).await;
            u.map(|_| ())
        }
        // Wat uitgaat, staat nog als stand in het register: de volgende ronde pakt het op.
        _ => {
            synchroniseer(&state).await;
            match stand(&state, &id) {
                Some(n) if n["status"] == "verwerkt" => Ok(()),
                Some(n) => Err(s(&n["reden"])),
                None => Err("bericht verdwenen".into()),
            }
        }
    };
    let b = stand(&state, &id).unwrap_or(Value::Null);
    match uitkomst {
        Ok(()) => {
            Json(json!({ "bericht": id, "status": "verwerkt", "zaak": b["zaak"] })).into_response()
        }
        Err(r) => (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(json!({ "bericht": id, "status": "fout", "reden": r })),
        )
            .into_response(),
    }
}

/// `GET /dso/status`: is the koppeling up, and how many berichten wait for beheer.
async fn status(State(state): State<AppState>, headers: HeaderMap) -> Response {
    let wie = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    if !beheer(&wie) {
        return problem(
            StatusCode::FORBIDDEN,
            "Forbidden",
            "Alleen voor functioneel beheer.",
            None,
        );
    }
    let Some(dso) = state.dso.clone() else {
        return Json(json!({ "gekoppeld": false })).into_response();
    };
    let fouten = zoek(
        &state,
        "openevents.koppelbericht",
        "koppeling = 'dso' AND status = 'fout'",
    )
    .len();
    let laatste = dso.laatste.lock().unwrap().clone();
    Json(json!({ "gekoppeld": true, "url": dso.url, "fouten": fouten, "laatsteSynchronisatie": laatste,
        "notificatiesTot": *dso.cursor.lock().await })).into_response()
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/dso/verzoeknotificatie", post(verzoeknotificatie))
        .route("/dso/berichten/{id}/opnieuw", post(opnieuw))
        .route("/dso/status", get(status))
}

/// For `main`: the koppeling and its rhythm, or nothing.
pub fn start(state: &AppState) {
    if state.dso.is_none() {
        return;
    }
    let elke = std::env::var("OPENEVENTS_DSO_INTERVAL")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(30);
    tokio::spawn(run(state.clone(), Duration::from_secs(elke)));
}
