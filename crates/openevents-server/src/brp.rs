//! Raadplegen van de BRP bij een zaak (docs/brp.md), with BRP API Personen 2.x.
//!
//! The caller names a case and nothing else. Which person, which fields and for which
//! purpose follow from the doelbinding for that kind of case (ADR-0009). The answer is
//! passed on and never stored; every question is in the log, without its contents, and
//! without a log entry there is no question. The BSN never leaves this module.

use std::collections::HashMap;
use std::path::Path as FsPath;
use std::time::Duration;

use axum::extract::{Path, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::{routing::post, Json, Router};
use chrono::{SecondsFormat, Utc};
use openevents_core::cql2::{self, ActorContext, Expr};
use openevents_core::{Actor, RegisterError};
use serde::Deserialize;
use serde_json::{json, Map, Value};

use crate::{error_response, problem, writer, AppState};

/// Largest answer that is read; one person is a few kB.
const MAX_BYTES: usize = 256 * 1024;

#[derive(Deserialize)]
struct Doelen {
    purposes: Vec<Doel>,
}
#[derive(Deserialize, Clone)]
struct Doel {
    id: String,
    version: String,
    title: String,
    #[serde(rename = "legalBasis")]
    legal_basis: Vec<Value>,
    actor: Option<String>,
    access: HashMap<String, Toegang>,
}
#[derive(Deserialize, Clone)]
struct Toegang {
    read: String,
    brp: Option<Vraag>,
}
#[derive(Deserialize, Clone)]
struct Vraag {
    /// The field of the case that names the person, as an actor.
    person: String,
    fields: Vec<String>,
}
#[derive(Deserialize)]
struct Aansluitingen {
    bindings: Vec<Aansluiting>,
}
#[derive(Deserialize)]
struct Aansluiting {
    workflow: String,
    purpose: String,
    version: String,
    #[serde(rename = "processingActivity")]
    processing_activity: String,
    actor: Option<String>,
}

/// One purpose as this organisation uses it, for one kind of case.
struct Regel {
    doel: Doel,
    vraag: Vraag,
    werkstap: String,
    verwerking: String,
    /// All must hold: the actor rule of the purpose, the local one and `read`.
    voorwaarden: Vec<Expr>,
}

pub struct Brp {
    url: String,
    sleutel: String,
    regels: HashMap<String, Regel>,
    /// From the actor in a case to a BSN. Stand-in for the service that knows this
    /// (docs/brp.md); deliberately not a resource in the register.
    identiteiten: HashMap<String, String>,
    http: reqwest::Client,
}

impl Brp {
    /// Refuses anything ambiguous: an unknown purpose or version, two purposes for one
    /// kind of case, a rule that does not parse.
    pub fn new(
        url: &str,
        sleutel: &str,
        doelen: Value,
        aansluitingen: Value,
        identiteiten: Value,
    ) -> Result<Brp, String> {
        let fout = |wat: &str, e: &dyn std::fmt::Display| format!("{wat}: {e}");
        let doelen: Doelen = serde_json::from_value(doelen).map_err(|e| fout("doelen", &e))?;
        let aansluitingen: Aansluitingen =
            serde_json::from_value(aansluitingen).map_err(|e| fout("aansluiting", &e))?;
        let mut regels: HashMap<String, Regel> = HashMap::new();
        for a in aansluitingen.bindings {
            let doel = doelen
                .purposes
                .iter()
                .find(|d| d.id == a.purpose && d.version == a.version)
                .ok_or_else(|| format!("onbekend doel {} {}", a.purpose, a.version))?;
            for (soort, toegang) in &doel.access {
                let Some(vraag) = &toegang.brp else { continue };
                if vraag.fields.is_empty() {
                    return Err(format!("{}: geen velden", doel.id));
                }
                let voorwaarden = [&doel.actor, &a.actor, &Some(toegang.read.clone())]
                    .into_iter()
                    .flatten()
                    .map(|r| cql2::parse_text(r).map_err(|e| format!("{}: {r}: {e:?}", doel.id)))
                    .collect::<Result<_, _>>()?;
                let regel = Regel {
                    doel: doel.clone(),
                    vraag: vraag.clone(),
                    werkstap: a.workflow.clone(),
                    verwerking: a.processing_activity.clone(),
                    voorwaarden,
                };
                if regels.insert(soort.clone(), regel).is_some() {
                    return Err(format!("twee doelen voor {soort}"));
                }
            }
        }
        Ok(Brp {
            url: format!("{}/personen", url.trim_end_matches('/')),
            sleutel: sleutel.into(),
            regels,
            identiteiten: serde_json::from_value(identiteiten)
                .map_err(|e| fout("identiteiten", &e))?,
            http: reqwest::Client::builder()
                .timeout(Duration::from_secs(10))
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .map_err(|e| fout("http", &e))?,
        })
    }

    /// `OPENEVENTS_BRP_URL` turns it on; the rest must then be there and correct.
    pub fn from_env() -> Option<Result<Brp, String>> {
        let env = |k: &str| std::env::var(k).ok().filter(|s| !s.is_empty());
        let url = env("OPENEVENTS_BRP_URL")?;
        let lees = |pad: &FsPath| -> Result<Value, String> {
            let b = std::fs::read(pad).map_err(|e| format!("{}: {e}", pad.display()))?;
            serde_json::from_slice(&b).map_err(|e| format!("{}: {e}", pad.display()))
        };
        Some((|| {
            let map = env("OPENEVENTS_BRP_DOELEN").ok_or("OPENEVENTS_BRP_DOELEN ontbreekt")?;
            let ids = env("OPENEVENTS_BRP_IDENTITEITEN")
                .ok_or("OPENEVENTS_BRP_IDENTITEITEN ontbreekt")?;
            let map = FsPath::new(&map);
            Brp::new(
                &url,
                &env("OPENEVENTS_BRP_API_KEY").unwrap_or_default(),
                lees(&map.join("doelen.json"))?,
                lees(&map.join("aansluiting.json"))?,
                lees(FsPath::new(&ids))?,
            )
        })())
    }

    /// Which parts of the addressee a letter in this kind of case can get: only what the
    /// purpose asks for (`naam`, `adres`, `aanhef`).
    pub fn ontvanger(&self, soort: &str) -> Vec<&'static str> {
        let Some(r) = self.regels.get(soort) else {
            return vec![];
        };
        let heeft = |p: &str| r.vraag.fields.iter().any(|f| f == p || f == "adressering");
        [
            ("naam", "adressering.aanschrijfwijze"),
            ("adres", "adressering.adresregel1"),
            ("aanhef", "adressering.aanhef"),
        ]
        .into_iter()
        .filter(|(_, p)| heeft(p))
        .map(|(n, _)| n)
        .collect()
    }

    /// The kinds of case with a purpose, for the werkplek.
    pub fn soorten(&self) -> Vec<&str> {
        self.regels.keys().map(String::as_str).collect()
    }

    /// Ask for one person. `Ok(None)` is a person the BRP does not know. The error is
    /// for our own log and has no personal data in it.
    async fn vraag(&self, bsn: &str, velden: &[String]) -> Result<Option<Value>, String> {
        let mut r = self
            .http
            .post(&self.url)
            .header("x-api-key", &self.sleutel)
            .header("accept", "application/json")
            .json(&json!({
                "type": "RaadpleegMetBurgerservicenummer",
                "burgerservicenummer": [bsn],
                "fields": velden,
            }))
            .send()
            .await
            .map_err(|e| format!("niet bereikbaar: {}", e.without_url()))?;
        if !r.status().is_success() {
            return Err(format!("status {}", r.status().as_u16()));
        }
        let mut bytes = Vec::new();
        while let Some(deel) = r.chunk().await.map_err(|_| "antwoord afgebroken")? {
            bytes.extend_from_slice(&deel);
            if bytes.len() > MAX_BYTES {
                return Err("antwoord te groot".into());
            }
        }
        let v: Value = serde_json::from_slice(&bytes).map_err(|_| "antwoord is geen JSON")?;
        match v["personen"].as_array().map(Vec::as_slice) {
            Some([]) => Ok(None),
            Some([p]) if p.is_object() => Ok(Some(alleen(p, velden))),
            _ => Err("onverwacht antwoord".into()),
        }
    }
}

/// Keep what was asked, plus the three facts the BRP adds on its own. The BRP already
/// filters; this makes sure that a mistake there does not reach the screen.
fn alleen(persoon: &Value, velden: &[String]) -> Value {
    let mut uit = Map::new();
    for naam in ["geheimhoudingPersoonsgegevens", "opschortingBijhouding"] {
        if let Some(v) = persoon.get(naam) {
            uit.insert(naam.into(), v.clone());
        }
    }
    let mut uit = Value::Object(uit);
    for pad in velden {
        let delen: Vec<&str> = pad.split('.').collect();
        neem(persoon, &mut uit, &delen);
    }
    uit
}
fn neem(van: &Value, naar: &mut Value, pad: &[&str]) {
    let (Some(bron), Some(doel)) = (van.as_object(), naar.as_object_mut()) else {
        return;
    };
    let Some(v) = bron.get(pad[0]) else { return };
    if pad.len() == 1 {
        doel.insert(pad[0].into(), v.clone());
        return;
    }
    if !v.is_object() {
        return;
    }
    let hier = doel.entry(pad[0]).or_insert_with(|| json!({}));
    for extra in ["inOnderzoek", "indicatieVastgesteldVerblijftNietOpAdres"] {
        if let Some(x) = v.get(extra) {
            hier[extra] = x.clone();
        }
    }
    neem(v, hier, &pad[1..]);
}

/// What a caseworker must know before using the answer. `blokkeert` stops a letter.
fn signalen(p: &Value) -> Vec<Value> {
    let mut uit = vec![];
    let mut meld = |code: &str, tekst: &str, blokkeert: bool| {
        uit.push(json!({ "code": code, "tekst": tekst, "blokkeert": blokkeert }))
    };
    match p["opschortingBijhouding"]["reden"]["code"].as_str() {
        Some("O") => meld(
            "overleden",
            "Deze persoon is overleden. Schrijf deze persoon niet aan.",
            true,
        ),
        Some("E") => meld(
            "geemigreerd",
            "Deze persoon woont niet meer in Nederland.",
            false,
        ),
        Some("F" | "W") => meld(
            "persoonslijst-vervallen",
            "Deze inschrijving in de BRP is vervallen. Gebruik deze gegevens niet.",
            true,
        ),
        Some(_) => meld(
            "opgeschort",
            "De BRP werkt de gegevens van deze persoon niet meer bij.",
            false,
        ),
        None => {}
    }
    if p["geheimhoudingPersoonsgegevens"] == true {
        meld(
            "geheimhouding",
            "Geheimhouding: geef deze gegevens niet aan anderen.",
            false,
        );
    }
    if p["adressering"]["indicatieVastgesteldVerblijftNietOpAdres"] == true {
        meld(
            "niet-op-adres",
            "De gemeente heeft vastgesteld dat deze persoon niet op dit adres woont.",
            true,
        );
    }
    if in_onderzoek(p) {
        meld(
            "in-onderzoek",
            "Deze gegevens zijn in onderzoek en kunnen onjuist zijn.",
            false,
        );
    }
    uit
}
fn in_onderzoek(v: &Value) -> bool {
    v.as_object().is_some_and(|o| {
        o.get("inOnderzoek").is_some_and(|x| !x.is_null()) || o.values().any(in_onderzoek)
    })
}

/// Name, address and opening line for a letter, when the purpose includes them.
fn ontvanger(p: &Value) -> Value {
    let a = &p["adressering"];
    let regels = |delen: &[&Value]| {
        let r: Vec<&str> = delen.iter().filter_map(|v| v.as_str()).collect();
        r.join("\n")
    };
    let wijze = &a["aanschrijfwijze"];
    let mut uit = json!({
        "naam": regels(&[&wijze["aanspreekvorm"], &wijze["naam"]]),
        "aanhef": a["aanhef"],
    });
    if a["adresregel1"].is_string() {
        uit["adres"] = json!(regels(&[
            &a["adresregel1"],
            &a["adresregel2"],
            &a["adresregel3"],
            &a["land"]["omschrijving"],
        ]));
    }
    uit
}

fn fout(status: StatusCode, tekst: &str) -> Response {
    problem(status, "BRP", tekst, None)
}

/// Ask the BRP about the person in this case, for the purpose that goes with it.
pub(crate) async fn raadpleeg(
    state: &AppState,
    wie: &Actor,
    zaak: &str,
) -> Result<Value, Response> {
    let Some(brp) = &state.brp else {
        return Err(fout(
            StatusCode::NOT_FOUND,
            "De BRP is hier niet aangesloten.",
        ));
    };
    // First the ordinary right to this case: who may not see it, learns nothing here.
    state
        .register
        .get_subject(wie, zaak)
        .map_err(error_response)?;
    let z = state
        .register
        .load_record(zaak)
        .map_err(error_response)?
        .map(|r| r.representation())
        .unwrap_or_default();
    // Then the purpose, also for an administrator: managing the system is not a reason
    // to look someone up.
    let ctx = ActorContext {
        id: wie.id.clone(),
        claims: wie.claims.clone(),
    };
    let regel = z["_meta"]["type"]
        .as_str()
        .and_then(|t| brp.regels.get(t))
        .filter(|r| r.voorwaarden.iter().all(|e| e.eval(&z, &ctx)))
        .ok_or_else(|| {
            fout(
                StatusCode::FORBIDDEN,
                "U hebt bij deze zaak geen doel om de BRP te raadplegen.",
            )
        })?;
    let persoon = z[&regel.vraag.person].as_str().unwrap_or_default();
    let Some(bsn) = brp.identiteiten.get(persoon) else {
        return Err(fout(
            StatusCode::UNPROCESSABLE_ENTITY,
            "Van deze persoon is geen BSN bekend. De BRP is niet geraadpleegd.",
        ));
    };

    // The log comes first. If it cannot be written, nothing is asked; if the outcome
    // cannot be written, nothing is shown.
    let id = format!("urn:uuid:{}", uuid::Uuid::now_v7());
    let geen_log = |e: RegisterError| {
        tracing::error!("BRP: raadpleging niet gelogd: {e:?}");
        fout(
            StatusCode::SERVICE_UNAVAILABLE,
            "De raadpleging kan niet worden vastgelegd. Daarom krijgt u geen gegevens.",
        )
    };
    log(
        state,
        &id,
        "gestart",
        json!({ "resourceId": id, "type": "openevents.raadpleging", "resourceData": {
            "bron": "BRP", "zaak": zaak, "betrokkene": persoon, "medewerker": wie.id,
            "werkstap": regel.werkstap, "doel": regel.doel.id, "doelversie": regel.doel.version,
            "doeltitel": regel.doel.title, "verwerking": regel.verwerking,
            "velden": regel.vraag.fields, "gestart": nu(), "uitkomst": "gestart",
        } }),
    )
    .await
    .map_err(geen_log)?;
    let antwoord = brp.vraag(bsn, &regel.vraag.fields).await;
    let uitkomst = match &antwoord {
        Ok(Some(_)) => "geleverd",
        Ok(None) => "niet-gevonden",
        Err(_) => "mislukt",
    };
    log(
        state,
        &id,
        "afgerond",
        json!({ "resourceId": id, "type": "openevents.raadpleging",
            "patch": { "uitkomst": uitkomst, "afgerond": nu() } }),
    )
    .await
    .map_err(geen_log)?;

    match antwoord {
        Ok(Some(p)) => Ok(json!({
            "doel": { "titel": regel.doel.title, "grondslag": regel.doel.legal_basis, "werkstap": regel.werkstap },
            "signalen": signalen(&p),
            "ontvanger": ontvanger(&p),
            "persoon": p,
            "geraadpleegd": nu(),
        })),
        Ok(None) => Err(fout(
            StatusCode::NOT_FOUND,
            "De BRP kent deze persoon niet.",
        )),
        Err(e) => {
            tracing::warn!("BRP: {e}");
            Err(fout(
                StatusCode::BAD_GATEWAY,
                "De BRP geeft nu geen antwoord. Probeer het later opnieuw.",
            ))
        }
    }
}
fn nu() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}
async fn log(state: &AppState, id: &str, stap: &str, commit: Value) -> Result<(), RegisterError> {
    let wij = Actor {
        id: "urn:openevents:brp".into(),
        claims: json!({ "rol": "systeem" }),
        admin: false,
    };
    let event = json!({
        "specversion": "1.0", "id": uuid::Uuid::now_v7().to_string(), "source": "urn:openevents:brp",
        "type": format!("openevents.raadpleging.{stap}"), "subject": id, "data": { "commits": [commit] },
    });
    state
        .register
        .submit_with(&wij, event, &["openevents.basis".to_string()])
        .await
        .map(|_| ())
}

pub fn routes() -> Router<AppState> {
    Router::new().route("/werkplek/brp/{zaak}", post(toon))
}
/// A POST, because it does something: it leaves a trace, and must not be cached.
async fn toon(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(zaak): Path<String>,
) -> Result<Response, Response> {
    let wie = writer(&state, &headers).await?;
    let antwoord = raadpleeg(&state, &wie, &zaak).await?;
    Ok(([(header::CACHE_CONTROL, "no-store")], Json(antwoord)).into_response())
}
