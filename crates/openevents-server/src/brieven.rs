//! Isolated, opt-in DemoStack trial for ONE mapped objection and a fictional addressee.
//! No grants, user-provided service URLs, mail or production delivery.
use crate::{actor, error_response, problem, writer, AppState};
use axum::{
    body::Bytes,
    extract::{DefaultBodyLimit, Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use chrono::Utc;
use ring::digest::{digest, SHA256};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{env, path::PathBuf, time::Duration};
use tokio::{fs, sync::Mutex};

const DOCX: &str = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const LIMIT: usize = 1024 * 1024;
static LOCK: Mutex<()> = Mutex::const_new(());
type Result<T> = std::result::Result<T, Response>;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/werkplek/app.js", get(bundle))
        .route("/werkplek/status/{subject}", get(status))
        .route(
            "/werkplek/brieven/{subject}",
            get(show).post(change).layer(DefaultBodyLimit::max(LIMIT)),
        )
        .route("/werkplek/brieven/{subject}/{version}/{format}", get(file))
}
async fn bundle() -> Response {
    // Bare cargo builds retain the original generic client; Docker supplies the Vite bundle.
    let path =
        env::var("OPENEVENTS_WERKPLEK_JS").unwrap_or_else(|_| "werkplek/dist/werkplek.js".into());
    let js = fs::read(path).await.unwrap_or_default();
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

pub fn fixture() -> Option<String> {
    env::var("OE_BRIEF_SUBJECT")
        .ok()
        .filter(|s| s.starts_with("urn:demo:bezwaar:") && env::var("OE_BRIEF_RENDERER").is_ok())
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
fn dir(id: &str) -> PathBuf {
    PathBuf::from(env::var("OPENEVENTS_DATA").unwrap_or_else(|_| "data".into()))
        .join("briefproef")
        .join(hash(id.as_bytes()))
}

#[derive(Default, Serialize, Deserialize)]
struct Stand {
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
}
#[derive(Deserialize)]
struct Stap {
    actie: String,
    versie: usize,
    hash: String,
}

async fn access(s: &AppState, h: &HeaderMap, id: &str) -> Result<(String, Value)> {
    if fixture().as_deref() != Some(id) {
        return Err(StatusCode::NOT_FOUND.into_response());
    }
    let who = writer(s, h).await?;
    let z = s.register.get_subject(&who, id).map_err(error_response)?;
    if who.claims["rol"] != "medewerker"
        || who.claims["team"] != "bezwaar"
        || z["team"] != "bezwaar"
        || z["_meta"]["type"] != "nl.vng.bezwaar.bezwaar"
        || z["indiener"] != "https://id.example.nl/jan"
    {
        return Err(StatusCode::FORBIDDEN.into_response());
    }
    Ok((who.id, z))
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
) -> Result<Json<Stand>> {
    access(&s, &h, &id).await?;
    Ok(Json(load(&id).await?))
}
async fn file(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((id, n, ext)): Path<(String, usize, String)>,
) -> Result<Response> {
    access(&s, &h, &id).await?;
    let stand = load(&id).await?;
    let v = stand
        .versies
        .iter()
        .find(|v| v.nummer == n)
        .ok_or_else(conflict)?;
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
    Ok((
        [
            (header::CONTENT_TYPE, mime),
            (header::CACHE_CONTROL, "private, no-store"),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ],
        bytes,
    )
        .into_response())
}
fn client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(remote)
}
async fn render(z: &Value, body: Bytes) -> Result<(Vec<u8>, Vec<u8>)> {
    let input = if body.is_empty() {
        json!({"besluit":z["besluit"],"datum":z["horen"]["datum"],"locatie":z["horen"]["locatie"]})
    } else {
        json!({"docx":B64.encode(body)})
    };
    let resp = client()?
        .post(setting("OE_BRIEF_RENDERER")?)
        .json(&input)
        .send()
        .await
        .map_err(remote)?;
    if !resp.status().is_success() {
        return Err(error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "Gebruik een eenvoudig DOCX-bestand met alleen tekst en alinea’s.",
        ));
    }
    if resp.content_length().unwrap_or(u64::MAX) > 4 * LIMIT as u64 {
        return Err(conflict());
    }
    let pair: Value = resp.json().await.map_err(remote)?;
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
    {
        return Err(conflict());
    }
    Ok((docx, pdf))
}

async fn kopie_naar_documenten(endpoint: &str, who: &str, pdf: &[u8]) -> Result<String> {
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
    let title = "Uitnodiging hoorzitting";
    let info:Value=http.post(base).bearer_auth(&jwt).json(&json!({
        "bronorganisatie":org,"creatiedatum":Utc::now().date_naive(),"titel":title,"auteur":"Demogemeente",
        "taal":"nld","formaat":"application/pdf","bestandsnaam":"uitnodiging.pdf","inhoud":B64.encode(pdf),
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
    let (who, z) = access(&s, &headers, &id).await?;
    if z["horen"]["status"] != "gepland" {
        return Err(conflict());
    }
    let mut stand = load(&id).await?;
    let head = z["_meta"]["head"]
        .as_str()
        .ok_or_else(conflict)?
        .to_string();
    let n = stand.versies.len();
    if stand.bezig
        || (stand.verzending.is_some() && q.actie != "upload" && q.actie != "akkoord")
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
        "maak" | "upload"
            if (stand.gekoppeld(n).is_none() || stand.verzending.is_some())
                && ((q.actie == "maak" && n == 0 && body.is_empty())
                    || (q.actie == "upload" && n > 0 && !body.is_empty())) =>
        {
            let (docx, pdf) = render(&z, body).await?;
            let d = dir(&id);
            fs::create_dir_all(&d).await.map_err(storage)?;
            let nummer = n + 1;
            fs::write(d.join(format!("{nummer}.docx")), docx)
                .await
                .map_err(storage)?;
            fs::write(d.join(format!("{nummer}.pdf")), &pdf)
                .await
                .map_err(storage)?;
            stand.versies.push(Versie {
                nummer,
                sha256: hash(&pdf),
                gemaakt: Utc::now().to_rfc3339(),
                zaakstand: head,
            });
            stand.akkoord = None;
        }
        action if n > 0 && head == stand.versies[n - 1].zaakstand => {
            let pdf = fs::read(dir(&id).join(format!("{n}.pdf")))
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
                        save(&id, &stand).await?;
                        let url = kopie_naar_documenten(&endpoint, &who, &pdf).await?;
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
                        id: format!("{id}/brief/{n}"),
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
                    let destination = "urn:demo:postvak:jan";
                    let ack: Value = client()?
                        .post(setting("OE_BRIEF_SIMULATOR")?)
                        .json(
                            &json!({"zaak":id,"versie":n,"sha256":q.hash,"bestemming":destination}),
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
                        bestemming: destination.into(),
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
        "upload" => "openevents.brief.gewijzigd",
        "akkoord" => "openevents.brief.goedgekeurd",
        "registreer" => "openevents.brief.gekoppeld",
        "simuleer" => "openevents.brief.verzonden",
        _ => return Err(conflict()),
    };
    stand.log.push(json!({
        "type":event, "op":Utc::now(), "door":who, "versie":stand.versies.len(),
        "sha256":stand.versies.last().map(|v|&v.sha256)
    }));
    save(&id, &stand).await?;
    Ok(Json(stand))
}
