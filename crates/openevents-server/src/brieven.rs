//! Opt-in trial of letters in an objection: the invitation and the decision, each with its
//! own versions, approval and dispatch. Fictional addressees only.
//! No grants, user-provided service URLs, mail or production delivery.
use crate::{actor, error_response, problem, writer, AppState};
use axum::{
    body::Bytes,
    extract::{DefaultBodyLimit, Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use chrono::Utc;
use openevents_core::{tekst, SearchRequest};
use ring::digest::{digest, SHA256};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeSet, HashMap},
    env,
    path::PathBuf,
    sync::LazyLock,
    time::Duration,
};
use tokio::{
    fs,
    sync::{Mutex, RwLock},
};

const DOCX: &str = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const LIMIT: usize = 1024 * 1024;
static LOCK: Mutex<()> = Mutex::const_new(());
type Result<T> = std::result::Result<T, Response>;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/werkplek/app.js", get(bundle))
        .route("/werkplek/kaart.js", get(|| kaart("kaart.js")))
        .route(
            "/werkplek/kaart-worker.js",
            get(|| kaart("kaart-worker.js")),
        )
        .route("/werkplek/status/{subject}", get(status))
        .route(
            "/werkplek/brieven/{subject}",
            get(show).post(change).layer(DefaultBodyLimit::max(LIMIT)),
        )
        .route("/werkplek/brieven/{subject}/{version}/{format}", get(file))
        .route("/werkplek/brievenlijst/{subject}", get(lijst))
        .route("/werkplek/velden", get(velden))
        .route(
            "/werkplek/sjablonen/voorbeeld",
            post(voorbeeld).layer(DefaultBodyLimit::max(LIMIT)),
        )
}

/// What a template can fill in: name, label, kind, path in the case and an example value.
/// The server resolves the values; the renderer only receives the fields a letter uses.
const VELDEN: [(&str, &str, &str, &str, &str); 15] = [
    ("besluit", "Besluitnummer", "tekst", "/besluit", "VG-2026-1"),
    (
        "gronden",
        "Gronden van het bezwaar",
        "tekst",
        "/gronden",
        "De dakkapel past bij de woningen aan het Demoplein.",
    ),
    (
        "beslistermijn",
        "Uiterste beslisdatum",
        "datum",
        "/termijnEinde",
        "2027-03-10T23:59:59Z",
    ),
    (
        "hoorzitting.datum",
        "Datum en tijd hoorzitting",
        "datumtijd",
        "/horen/datum",
        "2027-01-15T09:00:00Z",
    ),
    (
        "hoorzitting.locatie",
        "Locatie hoorzitting",
        "tekst",
        "/horen/locatie",
        "Raadzaal, Demoplein 1",
    ),
    // Only in a letter about a decision: from the besluit itself, not from the case.
    (
        "beslissing.uitkomst",
        "Uitkomst van het bezwaar",
        "tekst",
        "/beslissing/uitkomst",
        "ongegrond",
    ),
    (
        "beslissing.datum",
        "Datum van de beslissing",
        "vandaag",
        "/beslissing/datum",
        "2027-02-01T09:00:00Z",
    ),
    (
        "beslissing.motivering",
        "Motivering",
        "regels",
        "/beslissing/motivering",
        "De dakkapel is hoger dan het bestemmingsplan toestaat.",
    ),
    (
        "beslissing.oordelen",
        "Oordeel per grond",
        "regels",
        "/beslissing/oordelen",
        "Hoogte van de dakkapel: ongegrond\nKleur van de dakkapel: gegrond",
    ),
    (
        "beslissing.nieuwBesluit",
        "Nieuw besluit",
        "regels",
        "/beslissing/nieuwBesluit",
        "U mag de dakkapel bouwen in antraciet.",
    ),
    ("vandaag", "Datum van vandaag", "vandaag", "", ""),
    ("gemeente", "Naam van de gemeente", "tekst", "", ""),
    // From the BRP, when it is connected (brp.rs). Looked up again for every version.
    (
        "ontvanger.naam",
        "Naam ontvanger (BRP)",
        "regels",
        "/naam",
        "J. Jansen",
    ),
    (
        "ontvanger.adres",
        "Adres ontvanger (BRP)",
        "regels",
        "/adres",
        "Kerkstraat 1\n1234 AB DEMODAM",
    ),
    (
        "ontvanger.aanhef",
        "Aanhef (BRP)",
        "tekst",
        "/aanhef",
        "Geachte heer Jansen",
    ),
];
/// House styles as data: the editor draws them in CSS, the renderer in PDF and DOCX.
/// All municipalities are fictional. The first one is the plain letter.
static HUISSTIJLEN: LazyLock<Vec<Value>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("huisstijlen.json")).expect("huisstijlen.json")
});
fn huisstijl(id: Option<&str>) -> Result<&'static Value> {
    let Some(id) = id else {
        return Ok(&HUISSTIJLEN[0]);
    };
    HUISSTIJLEN.iter().find(|h| h["id"] == id).ok_or_else(|| {
        error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "Deze huisstijl bestaat niet.",
        )
    })
}

pub fn renderer() -> bool {
    env::var("OE_BRIEF_RENDERER").is_ok()
}

/// A letter that belongs in this case now or did before. `open` is whether a new version
/// may be made; `beslissing` holds the values of the besluit the letter is about.
struct Soort {
    id: String,
    sjabloon: String,
    titel: String,
    open: bool,
    beslissing: Value,
}
const BEZWAAR: &str = "nl.vng.bezwaar.bezwaar";
/// Who a case is about, by the field its profile uses for that.
fn aanvrager(z: &Value) -> Option<&str> {
    ["indiener", "inwoner", "melder", "aanvrager", "verzoeker"]
        .iter()
        .find_map(|k| z[*k].as_str())
}
/// The letters of a case. An objection has its own; any other case has letters one after
/// another: a new one can be made once the last one went out.
async fn soorten(s: &AppState, who: &openevents_core::Actor, zaak: &str, z: &Value) -> Vec<Soort> {
    if z["_meta"]["type"] != BEZWAAR {
        index_klaar().await;
        let index = INDEX.read().await;
        let mut eigen: Vec<(usize, bool)> = index
            .iter()
            .flat_map(|i| i.values())
            .filter(|d| d.zaak == zaak)
            .filter_map(|d| Some((d.brief.strip_prefix("brief-")?.parse().ok()?, d.verstuurd)))
            .collect();
        eigen.sort();
        let volgende = eigen.last().map_or(1, |(n, _)| n + 1);
        if eigen.last().is_none_or(|(_, weg)| *weg) {
            eigen.push((volgende, false));
        }
        return eigen
            .into_iter()
            .map(|(n, weg)| Soort {
                id: format!("brief-{n}"),
                sjabloon: "brief".into(),
                titel: if n == 1 {
                    "Brief".into()
                } else {
                    format!("Brief {n}")
                },
                open: !weg,
                beslissing: Value::Null,
            })
            .collect();
    }
    let mut uit = vec![];
    if z["horen"]["datum"].is_string() {
        uit.push(Soort {
            id: "uitnodiging".into(),
            sjabloon: "uitnodiging".into(),
            titel: "Uitnodiging hoorzitting".into(),
            open: z["horen"]["status"] == "gepland",
            beslissing: Value::Null,
        });
    }
    let aantal = z["aantalBesluiten"].as_u64().unwrap_or(0);
    let besluiten: Vec<(u64, Value)> = (1..=aantal)
        .filter_map(|n| {
            let id = format!("{zaak}/besluit/{n}");
            Some((n, s.register.get_subject(who, &id).ok()?))
        })
        .collect();
    for (n, b) in &besluiten {
        if b["soort"] != "beslissing-op-bezwaar" {
            continue;
        }
        let nieuw = besluiten.iter().find(|(_, x)| {
            x["soort"] == "nieuw-besluit" && x["opGrondVan"] == b["_meta"]["subject"]
        });
        let oordelen: Vec<String> = b["oordelen"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|o| {
                Some(format!(
                    "{}: {}",
                    o["grond"].as_str()?,
                    o["oordeel"].as_str()?
                ))
            })
            .collect();
        uit.push(Soort {
            id: format!("beslissing-{n}"),
            sjabloon: "beslissing".into(),
            titel: "Beslissing op bezwaar".into(),
            open: b["status"] == "geldig",
            beslissing: json!({
                "uitkomst": b["uitkomst"].as_str().unwrap_or_default().replace("deels-", "deels "),
                "datum": b["datum"], "motivering": b["motivering"],
                "oordelen": oordelen.join("\n"),
                "nieuwBesluit": nieuw.map(|(_, x)| x["inhoud"].clone()),
            }),
        });
    }
    uit
}

fn gebruikte_velden(node: &Value, uit: &mut Vec<String>) {
    if node["type"] == "veld" {
        uit.push(node["attrs"]["naam"].as_str().unwrap_or_default().into());
    }
    for kind in node["content"].as_array().into_iter().flatten() {
        gebruikte_velden(kind, uit);
    }
}
/// Values for the fields in this text: from the case, or example values without one.
/// A field without a value is an error that names it, never an empty spot in a letter.
fn waarden(
    inhoud: &Value,
    zaak: Option<&Value>,
    stijl: &Value,
    ontvanger: Option<&Value>,
) -> Result<Value> {
    let mut namen = vec![];
    gebruikte_velden(inhoud, &mut namen);
    let mut uit = serde_json::Map::new();
    for naam in namen {
        // A field of the case itself, from its profile: zaak.hulpvraag is /hulpvraag.
        let eigen = naam
            .strip_prefix("zaak.")
            .filter(|k| !k.is_empty() && k.chars().all(|c| c.is_ascii_alphanumeric()));
        let gevonden = match eigen {
            Some(k) => Some((naam.as_str(), k, "regels", format!("/{k}"), "…")),
            None => VELDEN
                .iter()
                .find(|v| v.0 == naam)
                .map(|(n, l, s, p, vb)| (*n, *l, *s, p.to_string(), *vb)),
        };
        let Some((_, label, soort, pad, vb)) = gevonden else {
            return Err(error(
                StatusCode::UNPROCESSABLE_ENTITY,
                "De tekst bevat een invulveld dat niet bestaat.",
            ));
        };
        let waarde = match zaak {
            _ if naam == "vandaag" => Some(Utc::now().to_rfc3339()),
            _ if naam == "gemeente" => stijl["gemeente"].as_str().map(String::from),
            Some(_) if naam.starts_with("ontvanger.") => ontvanger
                .and_then(|o| o.pointer(&pad))
                .and_then(Value::as_str)
                .map(String::from),
            Some(z) => match z.pointer(&pad) {
                Some(Value::String(s)) => Some(s.clone()),
                Some(Value::Number(n)) => Some(n.to_string()),
                Some(Value::Array(l)) => Some(
                    l.iter()
                        .filter_map(Value::as_str)
                        .collect::<Vec<_>>()
                        .join(", "),
                ),
                _ => None,
            },
            None => Some((*vb).into()),
        };
        let Some(waarde) = waarde.filter(|w| !w.trim().is_empty()) else {
            return Err(error(
                StatusCode::UNPROCESSABLE_ENTITY,
                &format!("Het veld \u{201c}{label}\u{201d} is nog leeg in deze zaak."),
            ));
        };
        // A moment from the case reads as a date, as in the editor.
        let soort = if eigen.is_some() && chrono::DateTime::parse_from_rfc3339(&waarde).is_ok() {
            "datum"
        } else {
            soort
        };
        uit.insert(naam, json!({"soort":soort,"waarde":waarde}));
    }
    Ok(Value::Object(uit))
}
/// Who the letter goes to, only when the text uses it. Someone who died or does not live
/// at the address gets no letter.
async fn ontvanger(
    s: &AppState,
    h: &HeaderMap,
    zaak: &str,
    inhoud: &Value,
) -> Result<Option<Value>> {
    let mut namen = vec![];
    gebruikte_velden(inhoud, &mut namen);
    if !namen.iter().any(|n| n.starts_with("ontvanger.")) {
        return Ok(None);
    }
    let v = crate::brp::raadpleeg(s, &writer(s, h).await?, zaak).await?;
    aan_te_schrijven(v).map(Some)
}
fn aan_te_schrijven(mut v: Value) -> Result<Value> {
    if let Some(stop) = v["signalen"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|x| x["blokkeert"] == true)
    {
        return Err(error(
            StatusCode::UNPROCESSABLE_ENTITY,
            stop["tekst"].as_str().unwrap_or_default(),
        ));
    }
    Ok(v["ontvanger"].take())
}
fn lees_inhoud(body: &[u8]) -> Result<Value> {
    serde_json::from_slice::<Value>(body)
        .ok()
        .filter(|v| v["type"] == "doc" && v["content"].is_array())
        .ok_or_else(|| {
            error(
                StatusCode::UNPROCESSABLE_ENTITY,
                "De brieftekst is ongeldig.",
            )
        })
}
#[derive(Deserialize)]
struct VoorSoort {
    soort: Option<String>,
}
/// "hulpvraag" as "Hulpvraag", "onderzoekTot" as "Onderzoek tot".
fn leesbaar(k: &str) -> String {
    let mut uit = String::new();
    for (i, c) in k.chars().enumerate() {
        if i == 0 {
            uit.extend(c.to_uppercase());
        } else if c.is_uppercase() {
            uit.push(' ');
            uit.extend(c.to_lowercase());
        } else {
            uit.push(c);
        }
    }
    uit
}
/// The fields for letters in one kind of case. The fields of an objection are its own;
/// for any case the texts in its profile can go in a letter, as `zaak.<veld>`.
async fn velden(
    State(s): State<AppState>,
    h: HeaderMap,
    Query(q): Query<VoorSoort>,
) -> Result<Json<Value>> {
    let who = medewerker(&s, &h).await?;
    let soort = q.soort.unwrap_or_else(|| BEZWAAR.into());
    let ontvanger = s
        .brp
        .as_ref()
        .map(|b| b.ontvanger(&soort))
        .unwrap_or_default();
    let algemeen = |n: &str| n == "vandaag" || n == "gemeente" || n.starts_with("ontvanger.");
    let mut lijst: Vec<Value> = VELDEN
        .iter()
        .filter(|v| {
            v.0.strip_prefix("ontvanger.").is_none_or(|o| ontvanger.contains(&o))
                && (soort == BEZWAAR || algemeen(v.0))
        })
        .map(|(naam, label, soort, pad, voorbeeld)| {
            let brief = naam.starts_with("beslissing.").then_some("beslissing");
            json!({"naam":naam,"label":label,"soort":soort,"pad":pad,"voorbeeld":voorbeeld,"brief":brief})
        })
        .collect();
    let profiel = s
        .register
        .profile_of_type(&soort)
        .and_then(|p| s.register.get_profile(&p));
    let Some(type_) = profiel
        .as_ref()
        .map(|p| &p["types"][&soort])
        .filter(|t| t.is_object())
    else {
        return Err(error(StatusCode::NOT_FOUND, "Dit soort zaak bestaat niet."));
    };
    if soort != BEZWAAR {
        let overslaan = ["status", "team", "behandelaar", "zaak", "module", "naam"];
        for (k, v) in type_["schema"]["properties"]
            .as_object()
            .into_iter()
            .flatten()
        {
            let tekst =
                v["type"] == "string" || (v["type"] == "array" && v["items"]["type"] == "string");
            let id = v["format"] == "uri" || aanvrager(&json!({ k.as_str(): "x" })).is_some();
            if !tekst
                || id
                || overslaan.contains(&k.as_str())
                || !k.chars().all(|c| c.is_ascii_alphanumeric())
            {
                continue;
            }
            let label = v["title"]
                .as_str()
                .map(String::from)
                .unwrap_or_else(|| leesbaar(k));
            let datum = v["format"] == "date-time" || v["format"] == "date";
            lijst.push(json!({"naam":format!("zaak.{k}"),"label":label,"soort":if datum {"datum"} else {"regels"},
                "pad":format!("/{k}"),"voorbeeld":format!("[{label}]"),"brief":null}));
        }
    }
    let brieven = if soort == BEZWAAR {
        json!([{"id":"uitnodiging","titel":"Uitnodiging hoorzitting"},{"id":"beslissing","titel":"Beslissing op bezwaar"}])
    } else {
        json!([{"id":"brief","titel":"Brief"}])
    };
    Ok(Json(
        json!({ "soort": soort, "titel": type_["title"], "team": who.claims["team"], "velden": lijst,
        "brieven": brieven, "huisstijlen": &*HUISSTIJLEN }),
    ))
}
async fn medewerker(s: &AppState, h: &HeaderMap) -> Result<openevents_core::Actor> {
    let who = writer(s, h).await?;
    if who.claims["rol"] != "medewerker" {
        return Err(StatusCode::FORBIDDEN.into_response());
    }
    Ok(who)
}
#[derive(Deserialize)]
struct Formaat {
    formaat: String,
    huisstijl: Option<String>,
}
/// Export a template with example values. Stores nothing and reads no case.
async fn voorbeeld(
    State(s): State<AppState>,
    h: HeaderMap,
    Query(q): Query<Formaat>,
    body: Bytes,
) -> Result<Response> {
    medewerker(&s, &h).await?;
    let inhoud = lees_inhoud(&body)?;
    let stijl = huisstijl(q.huisstijl.as_deref())?;
    let waarden = waarden(&inhoud, None, stijl, None)?;
    let brief = render(json!({"inhoud":inhoud,"waarden":waarden,"huisstijl":stijl})).await?;
    match q.formaat.as_str() {
        "pdf" => Ok(bijlage("application/pdf", brief.pdf)),
        "docx" => Ok(bijlage(DOCX, brief.docx)),
        _ => Err(StatusCode::NOT_FOUND.into_response()),
    }
}
fn bijlage(mime: &'static str, bytes: Vec<u8>) -> Response {
    (
        [
            (header::CONTENT_TYPE, mime),
            (header::CACHE_CONTROL, "private, no-store"),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ],
        bytes,
    )
        .into_response()
}
fn bundle_path() -> String {
    env::var("OPENEVENTS_WERKPLEK_JS").unwrap_or_else(|_| "werkplek/dist/werkplek.js".into())
}
/// The map sits next to the bundle and is only fetched when a map is on screen.
async fn kaart(bestand: &'static str) -> Response {
    let path = std::path::Path::new(&bundle_path()).with_file_name(bestand);
    match fs::read(path).await {
        Ok(js) => (
            [
                (header::CONTENT_TYPE, "text/javascript; charset=utf-8"),
                (header::CACHE_CONTROL, "max-age=3600"),
            ],
            js,
        )
            .into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}
async fn bundle() -> Response {
    // Bare cargo builds retain the original generic client; Docker supplies the Vite bundle.
    let js = fs::read(bundle_path()).await.unwrap_or_default();
    (
        [
            (header::CONTENT_TYPE, "text/javascript; charset=utf-8"),
            (header::CACHE_CONTROL, "no-cache"),
        ],
        js,
    )
        .into_response()
}
async fn status(
    State(s): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    let who = actor(&s, &headers).await?;
    let z = s.register.get_subject(&who, &id).map_err(error_response)?;
    Ok(Json(
        json!({"type":z["_meta"]["type"],"status":z["status"],"team":z["team"]}),
    ))
}

/// The case the trial is for, or `*` for every objection. The last only counts with dev
/// auth, so never where real people log in.
pub fn proef(dev_auth: bool) -> Option<String> {
    env::var("OE_BRIEF_SUBJECT").ok().filter(|s| {
        ((s == "*" && dev_auth) || s.starts_with("urn:demo:bezwaar:"))
            && env::var("OE_BRIEF_RENDERER").is_ok()
    })
}
fn error(code: StatusCode, text: &str) -> Response {
    problem(code, "Briefproef", text, None)
}
fn storage<E>(_: E) -> Response {
    error(
        StatusCode::INTERNAL_SERVER_ERROR,
        "Kan de brief niet lezen of opslaan.",
    )
}
fn conflict() -> Response {
    error(
        StatusCode::CONFLICT,
        "De versie of zaak is gewijzigd of de stap is niet beschikbaar. Vernieuw het dossier.",
    )
}
fn remote<E>(_: E) -> Response {
    error(
        StatusCode::BAD_GATEWAY,
        "Geen bevestiging van de dienst. Er is niets als verzonden gemarkeerd.",
    )
}
fn setting(key: &str) -> Result<String> {
    env::var(key).map_err(|_| {
        error(
            StatusCode::SERVICE_UNAVAILABLE,
            "De briefproef is niet volledig ingesteld.",
        )
    })
}
fn hash(b: &[u8]) -> String {
    digest(&SHA256, b)
        .as_ref()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}
fn opslag() -> PathBuf {
    PathBuf::from(env::var("OPENEVENTS_DATA").unwrap_or_else(|_| "data".into())).join("briefproef")
}
fn dir(id: &str) -> PathBuf {
    opslag().join(hash(id.as_bytes()))
}
/// Where a letter lives: the invitation under the case, as before there were others.
fn briefid(zaak: &str, brief: &str) -> String {
    match brief {
        "uitnodiging" => format!("{zaak}/brief"),
        b => format!("{zaak}/brief/{b}"),
    }
}
fn map(zaak: &str, brief: &str) -> String {
    match brief {
        "uitnodiging" => zaak.into(),
        b => briefid(zaak, b),
    }
}
#[derive(Deserialize)]
struct Keuze {
    #[serde(default = "uitnodiging")]
    brief: String,
}
fn uitnodiging() -> String {
    "uitnodiging".into()
}

#[derive(Default, Serialize, Deserialize)]
struct Stand {
    /// Which letter this is, for search: the folder name is a hash.
    #[serde(default)]
    zaak: String,
    #[serde(default)]
    brief: String,
    versies: Vec<Versie>,
    akkoord: Option<String>,
    #[serde(default)]
    zaakdocumenten: Vec<Zaakdocument>,
    verzending: Option<Verzending>,
    bezig: bool,
    #[serde(default)]
    log: Vec<Value>,
}
/// The case is an OpenEvents subject, not a document-storage or external case ID.
#[derive(Serialize, Deserialize)]
struct Zaakdocument {
    id: String,
    zaak: String,
    versie: usize,
    sha256: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    opslagreferentie: Option<String>,
    gekoppeld: chrono::DateTime<Utc>,
}
impl Stand {
    fn gekoppeld(&self, n: usize) -> Option<&Zaakdocument> {
        self.zaakdocumenten.iter().find(|doc| doc.versie == n)
    }
}
// Scoped to the same caseworker-only endpoint as the document; never included in
// the generic audit stream. A later concept must not change this historical pointer.
#[derive(Serialize, Deserialize)]
struct Verzending {
    versie: usize,
    sha256: String,
    document: String,
    initiator: String,
    dienst: String,
    bestemming: String,
    bevestigd: chrono::DateTime<Utc>,
    bewijs: String,
}
#[derive(Serialize, Deserialize)]
struct Versie {
    nummer: usize,
    sha256: String,
    gemaakt: String,
    zaakstand: String,
    /// The template this letter started from, with the exact revision that was used.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    sjabloon: Option<Sjabloon>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    huisstijl: Option<String>,
}
#[derive(Clone, Serialize, Deserialize)]
struct Sjabloon {
    id: String,
    titel: String,
    revisie: String,
}
#[derive(Deserialize)]
struct Stap {
    actie: String,
    #[serde(default = "uitnodiging")]
    brief: String,
    versie: usize,
    hash: String,
    sjabloon: Option<String>,
    huisstijl: Option<String>,
}

async fn access(s: &AppState, h: &HeaderMap, id: &str) -> Result<(String, Value)> {
    let proef = proef(s.auth.dev_auth).filter(|p| p == "*" || p == id);
    let Some(proef) = proef else {
        return Err(StatusCode::NOT_FOUND.into_response());
    };
    let who = writer(s, h).await?;
    let z = s.register.get_subject(&who, id).map_err(error_response)?;
    // The team that handles the case, whatever kind of case it is.
    let team = z["team"].as_str().filter(|t| !t.is_empty());
    if who.claims["rol"] != "medewerker"
        || team.is_none()
        || who.claims["team"].as_str() != team
        || (proef != "*" && aanvrager(&z) != Some("https://id.example.nl/jan"))
    {
        return Err(StatusCode::FORBIDDEN.into_response());
    }
    Ok((who.id, z))
}
/// The letters in this case. The caseworker sees what can be made; the one who filed the
/// objection sees only what was sent, and only the version that was sent.
async fn lijst(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    let who = actor(&s, &h).await?;
    let indiener = s
        .register
        .get_subject(&who, &id)
        .is_ok_and(|z| aanvrager(&z) == Some(who.id.as_str()));
    if !indiener {
        let (_, z) = access(&s, &h, &id).await?;
        let mut uit = vec![];
        for b in soorten(&s, &who, &id, &z).await {
            let stand = load(&map(&id, &b.id)).await?;
            uit.push(
                json!({"id":b.id,"sjabloon":b.sjabloon,"titel":b.titel,"open":b.open,
                "verzonden":stand.verzending.is_some(),"log":stand.log,"beslissing":b.beslissing}),
            );
        }
        return Ok(Json(json!({ "brieven": uit })));
    }
    let z = s.register.get_subject(&who, &id).map_err(error_response)?;
    let mut uit = vec![];
    for b in soorten(&s, &who, &id, &z).await {
        if let Some(v) = load(&map(&id, &b.id)).await?.verzending {
            uit.push(json!({"id":b.id,"titel":b.titel,"versie":v.versie,"ontvangen":v.bevestigd}));
        }
    }
    Ok(Json(json!({ "post": uit })))
}
async fn load(id: &str) -> Result<Stand> {
    match fs::read(dir(id).join("stand.json")).await {
        Ok(b) => serde_json::from_slice(&b).map_err(storage),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Stand::default()),
        Err(e) => Err(storage(e)),
    }
}
async fn save(id: &str, stand: &Stand) -> Result<()> {
    let d = dir(id);
    fs::create_dir_all(&d).await.map_err(storage)?;
    fs::write(
        d.join("stand.tmp"),
        serde_json::to_vec(stand).map_err(storage)?,
    )
    .await
    .map_err(storage)?;
    fs::rename(d.join("stand.tmp"), d.join("stand.json"))
        .await
        .map_err(storage)
}
async fn show(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    Query(k): Query<Keuze>,
) -> Result<Json<Stand>> {
    access(&s, &h, &id).await?;
    Ok(Json(load(&map(&id, &k.brief)).await?))
}
async fn file(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((id, n, ext)): Path<(String, usize, String)>,
    Query(k): Query<Keuze>,
) -> Result<Response> {
    let who = actor(&s, &h).await?;
    let indiener = s
        .register
        .get_subject(&who, &id)
        .is_ok_and(|z| aanvrager(&z) == Some(who.id.as_str()));
    if !indiener {
        access(&s, &h, &id).await?;
    }
    let id = map(&id, &k.brief);
    let stand = load(&id).await?;
    if indiener && (ext != "pdf" || stand.verzending.as_ref().map(|v| v.versie) != Some(n)) {
        return Err(StatusCode::NOT_FOUND.into_response());
    }
    let v = stand
        .versies
        .iter()
        .find(|v| v.nummer == n)
        .ok_or_else(conflict)?;
    if ext == "json" {
        // The editable text. Versions from before the editor only have a DOCX.
        let d = dir(&id);
        return match fs::read(d.join(format!("{n}.json"))).await {
            Ok(b) => Ok(bijlage("application/json", b)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                let docx = fs::read(d.join(format!("{n}.docx")))
                    .await
                    .map_err(storage)?;
                let brief = render(json!({"docx":B64.encode(docx)})).await?;
                Ok(Json(brief.inhoud).into_response())
            }
            Err(e) => Err(storage(e)),
        };
    }
    let mime = match ext.as_str() {
        "docx" => DOCX,
        "pdf" => "application/pdf",
        _ => return Err(StatusCode::NOT_FOUND.into_response()),
    };
    let bytes = fs::read(dir(&id).join(format!("{n}.{ext}")))
        .await
        .map_err(storage)?;
    if ext == "pdf" && hash(&bytes) != v.sha256 {
        return Err(conflict());
    }
    Ok(bijlage(mime, bytes))
}
fn client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(remote)
}
struct Brief {
    docx: Vec<u8>,
    pdf: Vec<u8>,
    inhoud: Value,
}
/// One text in, DOCX and PDF out: from the editor, an uploaded DOCX or the default letter.
async fn render(input: Value) -> Result<Brief> {
    let resp = client()?
        .post(setting("OE_BRIEF_RENDERER")?)
        .json(&input)
        .send()
        .await
        .map_err(remote)?;
    if !resp.status().is_success() {
        return Err(error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "Deze tekst kan niet worden omgezet. Gebruik alleen koppen, alinea’s, lijsten, vet, cursief en onderstreept, en geen emoji.",
        ));
    }
    if resp.content_length().unwrap_or(u64::MAX) > 5 * LIMIT as u64 {
        return Err(conflict());
    }
    let mut pair: Value = resp.json().await.map_err(remote)?;
    let decode = |field: &str| {
        B64.decode(pair[field].as_str().unwrap_or_default())
            .map_err(remote)
    };
    let docx = decode("docx")?;
    let pdf = decode("pdf")?;
    if !docx.starts_with(b"PK")
        || !pdf.starts_with(b"%PDF-")
        || docx.len() > LIMIT
        || pdf.len() > LIMIT
        || pair["inhoud"]["type"] != "doc"
    {
        return Err(conflict());
    }
    Ok(Brief {
        docx,
        pdf,
        inhoud: pair["inhoud"].take(),
    })
}

pub(crate) async fn kopie_naar_documenten(
    endpoint: &str,
    who: &str,
    title: &str,
    bestandsnaam: &str,
    formaat: &str,
    pdf: &[u8],
) -> Result<String> {
    // Optional storage of the approved PDF. This endpoint cannot decide which
    // case owns the document. No case ID or relationship metadata is sent.
    let soort = setting("OE_BRIEF_IOT")?;
    let client_id = setting("OE_BRIEF_CLIENT")?;
    let secret = setting("OE_BRIEF_SECRET")?;
    let org = setting("OE_BRIEF_RSIN")?;
    let claims = json!({"iss":client_id,"client_id":client_id,"iat":Utc::now().timestamp(),"user_id":who,"user_representation":"Werkplek demo"});
    let jwt = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &claims,
        &jsonwebtoken::EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(remote)?;
    let http = client()?;
    let base = endpoint.trim_end_matches('/');
    let info:Value=http.post(base).bearer_auth(&jwt).json(&json!({
        "bronorganisatie":org,"creatiedatum":Utc::now().date_naive(),"titel":title,"auteur":"Demogemeente",
        "taal":"nld","formaat":formaat,"bestandsnaam":bestandsnaam,"inhoud":B64.encode(pdf),
        "status":"definitief","vertrouwelijkheidaanduiding":"vertrouwelijk","informatieobjecttype":soort
    })).send().await.map_err(remote)?.error_for_status().map_err(remote)?.json().await.map_err(remote)?;
    let url = info["url"]
        .as_str()
        .filter(|u| u.starts_with(&format!("{base}/")))
        .ok_or_else(conflict)?;
    Ok(url.into())
}
async fn change(
    State(s): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Query(q): Query<Stap>,
    body: Bytes,
) -> Result<Json<Stand>> {
    let _guard = LOCK.try_lock().map_err(|_| conflict())?;
    let (who, mut z) = access(&s, &headers, &id).await?;
    let lezer = writer(&s, &headers).await?;
    let brief = soorten(&s, &lezer, &id, &z)
        .await
        .into_iter()
        .find(|b| b.id == q.brief && b.open)
        .ok_or_else(conflict)?;
    z["beslissing"] = brief.beslissing;
    let opslag = map(&id, &brief.id);
    let mut stand = load(&opslag).await?;
    let head = z["_meta"]["head"]
        .as_str()
        .ok_or_else(conflict)?
        .to_string();
    let n = stand.versies.len();
    if stand.bezig
        || (stand.verzending.is_some()
            && !["upload", "bewerk", "akkoord"].contains(&q.actie.as_str()))
        || q.versie != n
        || q.hash
            != stand
                .versies
                .last()
                .map(|v| v.sha256.as_str())
                .unwrap_or_default()
    {
        return Err(conflict());
    }
    match q.actie.as_str() {
        "maak" | "upload" | "bewerk"
            if (stand.gekoppeld(n).is_none() || stand.verzending.is_some())
                && ((q.actie == "maak" && n == 0 && body.is_empty())
                    || (q.actie != "maak" && n > 0 && !body.is_empty())) =>
        {
            let mut sjabloon = stand.versies.last().and_then(|v| v.sjabloon.clone());
            let stijl_id = q
                .huisstijl
                .clone()
                .or_else(|| stand.versies.last().and_then(|v| v.huisstijl.clone()));
            let stijl = huisstijl(stijl_id.as_deref())?;
            let mut input = match (q.actie.as_str(), &q.sjabloon) {
                ("upload", _) => json!({"docx":B64.encode(body)}),
                ("bewerk", _) => {
                    let inhoud = lees_inhoud(&body)?;
                    let o = ontvanger(&s, &headers, &id, &inhoud).await?;
                    json!({"waarden":waarden(&inhoud, Some(&z), stijl, o.as_ref())?,"inhoud":inhoud})
                }
                (_, Some(bron)) => {
                    // Read with the rights of this caseworker; the client only names it.
                    let t = s
                        .register
                        .get_subject(&lezer, bron)
                        .map_err(error_response)?;
                    if t["_meta"]["type"] != "openevents.sjabloon"
                        || t["soort"] != z["_meta"]["type"]
                        || t["team"] != z["team"]
                        || t["brief"].as_str().unwrap_or("uitnodiging") != brief.sjabloon
                    {
                        return Err(conflict());
                    }
                    let tekst = |v: &Value| v.as_str().unwrap_or_default().to_string();
                    sjabloon = Some(Sjabloon {
                        id: bron.clone(),
                        titel: tekst(&t["titel"]),
                        revisie: tekst(&t["_meta"]["head"]),
                    });
                    let o = ontvanger(&s, &headers, &id, &t["inhoud"]).await?;
                    json!({"waarden":waarden(&t["inhoud"], Some(&z), stijl, o.as_ref())?,"inhoud":t["inhoud"]})
                }
                // Only the invitation has a built-in text.
                _ if brief.sjabloon != "uitnodiging" => {
                    return Err(error(
                        StatusCode::UNPROCESSABLE_ENTITY,
                        "Kies eerst een sjabloon voor deze brief.",
                    ))
                }
                _ => {
                    json!({"besluit":z["besluit"],"datum":z["horen"]["datum"],"locatie":z["horen"]["locatie"]})
                }
            };
            input["huisstijl"] = stijl.clone();
            let Brief { docx, pdf, inhoud } = render(input).await?;
            let d = dir(&opslag);
            fs::create_dir_all(&d).await.map_err(storage)?;
            let nummer = n + 1;
            fs::write(d.join(format!("{nummer}.docx")), docx)
                .await
                .map_err(storage)?;
            fs::write(d.join(format!("{nummer}.pdf")), &pdf)
                .await
                .map_err(storage)?;
            fs::write(d.join(format!("{nummer}.json")), inhoud.to_string())
                .await
                .map_err(storage)?;
            stand.versies.push(Versie {
                nummer,
                sha256: hash(&pdf),
                gemaakt: Utc::now().to_rfc3339(),
                zaakstand: head,
                sjabloon,
                huisstijl: stijl_id,
            });
            stand.akkoord = None;
        }
        action if n > 0 && head == stand.versies[n - 1].zaakstand => {
            let pdf = fs::read(dir(&opslag).join(format!("{n}.pdf")))
                .await
                .map_err(storage)?;
            if hash(&pdf) != q.hash {
                return Err(conflict());
            }
            match action {
                "akkoord" if stand.akkoord.is_none() => stand.akkoord = Some(q.hash),
                "registreer"
                    if stand.akkoord.as_ref() == Some(&q.hash) && stand.gekoppeld(n).is_none() =>
                {
                    let opslagreferentie = if let Ok(endpoint) = env::var("OE_BRIEF_DOCUMENTEN") {
                        // Persist an uncertainty marker before the remote write. Never
                        // retry blindly if the copy exists but its result was lost.
                        stand.bezig = true;
                        save(&opslag, &stand).await?;
                        let url = kopie_naar_documenten(
                            &endpoint,
                            &who,
                            &brief.titel,
                            &format!("{}.pdf", brief.titel.to_lowercase().replace(' ', "-")),
                            "application/pdf",
                            &pdf,
                        )
                        .await?;
                        let (_, current) = access(&s, &headers, &id).await?;
                        if current["_meta"]["head"] != head {
                            return Err(conflict());
                        }
                        stand.bezig = false;
                        Some(url)
                    } else {
                        None
                    };
                    stand.zaakdocumenten.push(Zaakdocument {
                        id: format!("{}/{n}", briefid(&id, &brief.id)),
                        zaak: id.clone(),
                        versie: n,
                        sha256: q.hash.clone(),
                        opslagreferentie,
                        gekoppeld: Utc::now(),
                    });
                }
                "simuleer"
                    if stand
                        .gekoppeld(n)
                        .is_some_and(|doc| doc.zaak == id && doc.sha256 == q.hash)
                        && stand.akkoord.as_ref() == Some(&q.hash) =>
                {
                    let naam = aanvrager(&z).unwrap_or_default();
                    let destination = format!(
                        "urn:demo:postvak:{}",
                        naam.rsplit('/').next().unwrap_or_default()
                    );
                    let ack: Value = client()?
                        .post(setting("OE_BRIEF_SIMULATOR")?)
                        .json(
                            &json!({"zaak":id,"brief":brief.id,"versie":n,"sha256":q.hash,"bestemming":destination}),
                        )
                        .send()
                        .await
                        .map_err(remote)?
                        .error_for_status()
                        .map_err(remote)?
                        .json()
                        .await
                        .map_err(remote)?;
                    if ack["sha256"] != q.hash
                        || ack["zaak"] != id
                        || ack["versie"] != n
                        || ack["bestemming"] != destination
                    {
                        return Err(conflict());
                    }
                    stand.verzending = Some(Verzending {
                        versie: n,
                        sha256: q.hash.clone(),
                        document: stand.gekoppeld(n).ok_or_else(conflict)?.id.clone(),
                        initiator: who.clone(),
                        dienst: "urn:demo:verzenddienst".into(),
                        bestemming: destination,
                        bevestigd: Utc::now(),
                        bewijs: ack["bewijs"]
                            .as_str()
                            .filter(|s| s.starts_with("SIM-") && s.len() > 4)
                            .ok_or_else(conflict)?
                            .into(),
                    });
                }
                _ => return Err(conflict()),
            }
        }
        _ => return Err(conflict()),
    }
    let event = match q.actie.as_str() {
        "maak" => "openevents.brief.aangemaakt",
        "upload" | "bewerk" => "openevents.brief.gewijzigd",
        "akkoord" => "openevents.brief.goedgekeurd",
        "registreer" => "openevents.brief.gekoppeld",
        "simuleer" => "openevents.brief.verzonden",
        _ => return Err(conflict()),
    };
    stand.log.push(json!({
        "type":event, "op":Utc::now(), "door":who, "versie":stand.versies.len(),
        "sha256":stand.versies.last().map(|v|&v.sha256)
    }));
    stand.zaak = id;
    stand.brief = brief.id;
    save(&opslag, &stand).await?;
    let map = dir(&opslag);
    if let Some(index) = INDEX.write().await.as_mut() {
        index.insert(map.clone(), doorzoekbaar(&map, &stand).await);
    }
    Ok(Json(stand))
}

// ---------- search ----------

/// The text of one version, as it is in the letter.
struct Tekst {
    versie: usize,
    tekst: Value,
    woorden: BTreeSet<String>,
}
struct Doorzoekbaar {
    zaak: String,
    brief: String,
    gemaakt: String,
    /// What the caseworker reads, and what the one who filed the objection reads.
    laatste: Option<Tekst>,
    verzonden: Option<Tekst>,
    verstuurd: bool,
}
/// The letters are files, not resources, so the index of the register does not have them.
/// Filled at the first search, kept up to date by `change`.
static INDEX: RwLock<Option<HashMap<PathBuf, Doorzoekbaar>>> = RwLock::const_new(None);

/// One line per paragraph.
fn platte_tekst(node: &Value, uit: &mut String) {
    if let Some(t) = node["text"].as_str() {
        uit.push_str(t);
    }
    if node["type"] == "hardBreak" {
        uit.push('\n');
    }
    if let Some(kinderen) = node["content"].as_array() {
        kinderen.iter().for_each(|k| platte_tekst(k, uit));
        if !uit.ends_with('\n') {
            uit.push('\n');
        }
    }
}
async fn doorzoekbaar(map: &std::path::Path, stand: &Stand) -> Doorzoekbaar {
    // Versions from before the editor have no text here; they follow with the next version.
    let lees = |n: usize| async move {
        let b = fs::read(map.join(format!("{n}.json"))).await.ok()?;
        let mut t = String::new();
        platte_tekst(&serde_json::from_slice(&b).ok()?, &mut t);
        let tekst = json!({ "tekst": t });
        Some(Tekst {
            versie: n,
            woorden: tekst::word_set(&tekst),
            tekst,
        })
    };
    Doorzoekbaar {
        zaak: stand.zaak.clone(),
        brief: stand.brief.clone(),
        gemaakt: stand
            .versies
            .last()
            .map(|v| v.gemaakt.clone())
            .unwrap_or_default(),
        laatste: lees(stand.versies.len()).await,
        verstuurd: stand.verzending.is_some(),
        verzonden: match &stand.verzending {
            Some(v) => lees(v.versie).await,
            None => None,
        },
    }
}
async fn index_klaar() {
    if INDEX.read().await.is_none() {
        let mut index = INDEX.write().await;
        if index.is_none() {
            *index = Some(bouw_index().await);
        }
    }
}
async fn bouw_index() -> HashMap<PathBuf, Doorzoekbaar> {
    let mut uit = HashMap::new();
    let Ok(mut mappen) = fs::read_dir(opslag()).await else {
        return uit;
    };
    while let Ok(Some(m)) = mappen.next_entry().await {
        let map = m.path();
        let stand = fs::read(map.join("stand.json"))
            .await
            .ok()
            .and_then(|b| serde_json::from_slice::<Stand>(&b).ok());
        if let Some(stand) = stand.filter(|s| !s.zaak.is_empty()) {
            uit.insert(map.clone(), doorzoekbaar(&map, &stand).await);
        }
    }
    uit
}
/// Adds the letters to what the register found. Who may read a letter is decided by the
/// same checks as opening it, for each hit.
pub async fn zoek(s: &AppState, h: &HeaderMap, req: &SearchRequest, gevonden: &mut Value) {
    if proef(s.auth.dev_auth).is_none() {
        return;
    }
    let Ok(who) = actor(s, h).await else { return };
    index_klaar().await;
    let vraag: Vec<String> = tekst::words(&req.tekst).take(10).collect();
    let index = INDEX.read().await;
    let mut uit = vec![];
    for d in index.iter().flat_map(|i| i.values()) {
        let raak = |t: &&Tekst| tekst::has_all(&t.woorden, &vraag);
        let (laatste, verzonden) = (
            d.laatste.as_ref().filter(raak),
            d.verzonden.as_ref().filter(raak),
        );
        if laatste.is_none() && verzonden.is_none() {
            continue;
        }
        let Ok(z) = s.register.get_subject(&who, &d.zaak) else {
            continue;
        };
        let t = if aanvrager(&z) == Some(who.id.as_str()) {
            verzonden
        } else if access(s, h, &d.zaak).await.is_ok() {
            laatste.or(verzonden)
        } else {
            None
        };
        let Some(t) = t else { continue };
        let titel = match d.brief.as_str() {
            "uitnodiging" => "Uitnodiging hoorzitting",
            b if b.starts_with("beslissing-") => "Beslissing op bezwaar",
            _ => "Brief",
        };
        let fragment = tekst::fragment(&t.tekst, &vraag, 60).unwrap_or_default().1;
        uit.push(
            json!({ "subject": briefid(&d.zaak, &d.brief), "type": "openevents.brief",
            "titel": titel, "versie": t.versie, "zaak": d.zaak, "zaaktype": z["_meta"]["type"],
            "veld": "tekst", "fragment": fragment, "updated": d.gemaakt }),
        );
    }
    if let Some(l) = gevonden["results"].as_array_mut() {
        l.append(&mut uit);
        l.sort_by(|a, b| b["updated"].as_str().cmp(&a["updated"].as_str()));
        let page = req.page_size.unwrap_or(50).clamp(1, 100);
        if l.len() > page {
            l.truncate(page);
            gevonden["volledig"] = json!(false);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tekst(naam: &str) -> Value {
        json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"veld","attrs":{"naam":naam}}]}]})
    }
    #[test]
    fn velden_komen_uit_de_zaak_en_nooit_leeg() {
        let zaak = json!({"besluit":"VG-1","gronden":"geheim","horen":{"locatie":" "}});
        let w = waarden(&tekst("besluit"), Some(&zaak), &HUISSTIJLEN[0], None).unwrap();
        // Only what the letter uses goes to the renderer.
        assert_eq!(w, json!({"besluit":{"soort":"tekst","waarde":"VG-1"}}));
        for naam in ["hoorzitting.datum", "hoorzitting.locatie", "bsn"] {
            let fout = waarden(&tekst(naam), Some(&zaak), &HUISSTIJLEN[0], None).unwrap_err();
            assert_eq!(fout.status(), StatusCode::UNPROCESSABLE_ENTITY);
        }
    }
    #[test]
    fn elk_veld_heeft_een_voorbeeld() {
        for (naam, ..) in VELDEN {
            assert!(
                waarden(&tekst(naam), None, &HUISSTIJLEN[0], None).is_ok(),
                "{naam}"
            );
        }
        assert!(huisstijl(Some("bestaat-niet")).is_err());
        let w = waarden(
            &tekst("gemeente"),
            None,
            huisstijl(Some("waterdam")).unwrap(),
            None,
        )
        .unwrap();
        assert_eq!(w["gemeente"]["waarde"], "Gemeente Waterdam");
        // The receiver comes from the BRP, never from a field of the case with that name.
        let o = json!({ "naam": "J. Jansen", "adres": "Kerkstraat 1\n1234 AB DEMODAM", "aanhef": null });
        let z = json!({ "naam": "Iemand anders" });
        let w = |naam: &str, o| waarden(&tekst(naam), Some(&z), &HUISSTIJLEN[0], o);
        let adres = w("ontvanger.adres", Some(&o)).unwrap();
        assert_eq!(
            adres["ontvanger.adres"],
            json!({ "soort": "regels", "waarde": "Kerkstraat 1\n1234 AB DEMODAM" })
        );
        assert!(w("ontvanger.naam", None).is_err());
        assert!(w("ontvanger.aanhef", Some(&o)).is_err());
        let antwoord = |blokkeert: bool| json!({ "ontvanger": o, "signalen": [{ "tekst": "x", "blokkeert": blokkeert }] });
        assert_eq!(aan_te_schrijven(antwoord(false)).unwrap(), o);
        assert!(aan_te_schrijven(antwoord(true)).is_err());
        assert!(lees_inhoud(b"{\"type\":\"doc\"}").is_err());
    }
}
