//! Bestanden: documents at a case, uploaded with the File Upload pattern of the VNG API Lab
//! (`patterns/file-upload`): a client asks for an upload session with the metadata, sends
//! the bytes with PUT to the `uploadUrl` it gets back (a pre-signed S3 url, or one of this
//! server), and reads `bestand.url` to see that the file arrived. Only who may read the
//! document (or who uploaded it) reads the record; that answer holds a `downloadUrl` that works
//! for five minutes.
//!
//! The record lives next to the bytes (`bestanden/<id>.json`), in the same storage.
use std::time::Duration;

use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{
    actor,
    bijlagen::{toegestaan, MAX_BYTES},
    opslag::{klopt, OPSLAG},
    problem, writer, AppState,
};

const UPLOAD: Duration = Duration::from_secs(15 * 60);
const DOWNLOAD: Duration = Duration::from_secs(5 * 60);

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Bestand {
    file_id: String,
    bestandsnaam: String,
    bestandsomvang: u64,
    content_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    titel: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    zaak: Option<String>,
    eigenaar: String,
    /// uploadInAfwachting, beschikbaar, verlopen of geweigerd.
    status: String,
    aangemaakt_op: DateTime<Utc>,
    verloopt_op: DateTime<Utc>,
    #[serde(skip_serializing_if = "Option::is_none")]
    informatieobject: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Aanvraag {
    bestandsnaam: String,
    bestandsomvang: u64,
    content_type: Option<String>,
    titel: Option<String>,
    zaak: Option<String>,
}

fn geldig(id: &str) -> bool {
    uuid::Uuid::parse_str(id).is_ok_and(|u| u.hyphenated().to_string() == id)
}
fn eigen(id: &str) -> String {
    format!("/bestanden/{id}/inhoud")
}

async fn lees(id: &str) -> Option<Bestand> {
    serde_json::from_slice(&OPSLAG.haal(&format!("bestanden/{id}.json")).await?).ok()
}
async fn schrijf(b: &Bestand) -> Result<(), String> {
    OPSLAG
        .zet(
            &format!("bestanden/{}.json", b.file_id),
            serde_json::to_vec(b).unwrap(),
        )
        .await
}

fn weergave(b: &Bestand) -> serde_json::Value {
    let mut v = serde_json::to_value(b).unwrap();
    v["url"] = json!(format!("/bestanden/{}", b.file_id));
    if let Some(o) = v.as_object_mut() {
        o.remove("eigenaar");
    }
    if b.status == "beschikbaar" {
        v["downloadUrl"] = json!(OPSLAG.download_url(
            &format!("bestanden/{}", b.file_id),
            &eigen(&b.file_id),
            &b.content_type,
            &b.bestandsnaam,
            DOWNLOAD
        ));
    }
    v
}

fn fout(status: StatusCode, titel: &str, tekst: &str) -> Response {
    problem(status, titel, tekst, None)
}

/// `POST /bestanden/upload-sessie`: one file; for five, five sessions.
pub async fn sessie(State(s): State<AppState>, h: HeaderMap, Json(a): Json<Aanvraag>) -> Response {
    let wie = match writer(&s, &h).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let soort = a
        .content_type
        .as_deref()
        .unwrap_or("")
        .split(';')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    if !toegestaan(&soort) {
        return fout(StatusCode::UNPROCESSABLE_ENTITY, "Unprocessable Content", "Dit soort bestand kan niet: alleen foto's, PDF, Word, Excel, OpenDocument, tekst en mp4.");
    }
    let naam = a.bestandsnaam.trim();
    if naam.is_empty() || naam.chars().count() > 200 {
        return fout(
            StatusCode::UNPROCESSABLE_ENTITY,
            "Unprocessable Content",
            "Een bestandsnaam is 1 tot 200 tekens.",
        );
    }
    if a.bestandsomvang == 0 || a.bestandsomvang > MAX_BYTES as u64 {
        return fout(
            StatusCode::PAYLOAD_TOO_LARGE,
            "Payload Too Large",
            "Een bestand is 1 byte tot 10 MB.",
        );
    }
    // A file for a case: only who may read that case.
    if let Some(z) = &a.zaak {
        if s.register.get_subject(&wie, z).is_err() {
            return fout(
                StatusCode::NOT_FOUND,
                "Not Found",
                "Die zaak is er niet, of u mag haar niet lezen.",
            );
        }
    }
    let nu = Utc::now();
    let b = Bestand {
        file_id: uuid::Uuid::new_v4().hyphenated().to_string(),
        bestandsnaam: naam.to_string(),
        bestandsomvang: a.bestandsomvang,
        content_type: soort,
        titel: a.titel.filter(|t| !t.trim().is_empty()),
        zaak: a.zaak,
        eigenaar: wie.id.clone(),
        status: "uploadInAfwachting".into(),
        aangemaakt_op: nu,
        verloopt_op: nu + chrono::Duration::from_std(UPLOAD).unwrap(),
        informatieobject: None,
    };
    if let Err(e) = schrijf(&b).await {
        tracing::error!("bestand {}: {e}", b.file_id);
        return fout(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Internal Server Error",
            "Opslaan lukte niet.",
        );
    }
    tracing::info!(actor = %wie.id, id = b.file_id, "upload-sessie");
    let upload = OPSLAG.upload_url(
        &format!("bestanden/{}", b.file_id),
        &eigen(&b.file_id),
        UPLOAD,
    );
    (StatusCode::CREATED, Json(json!({ "fileId": b.file_id, "uploadUrl": upload, "verlooptOp": b.verloopt_op, "bestand": weergave(&b) }))).into_response()
}

/// `GET /bestanden/{id}`: the record. After the upload this is where it becomes beschikbaar.
pub async fn bestand(State(s): State<AppState>, h: HeaderMap, Path(id): Path<String>) -> Response {
    let wie = match actor(&s, &h).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let niet = || {
        fout(
            StatusCode::NOT_FOUND,
            "Not Found",
            "Dit bestand is er niet, of u mag het niet lezen.",
        )
    };
    let Some(mut b) = (if geldig(&id) { lees(&id).await } else { None }) else {
        return niet();
    };
    // Who uploaded it, and who may read the document that points to it: so a document that
    // is internal for the team stays that, also for the indiener of the case.
    let mag = wie.admin || b.eigenaar == wie.id || leest_document(&s, &wie, &id);
    if !mag {
        return niet();
    }
    if b.status == "uploadInAfwachting" {
        let sleutel = format!("bestanden/{id}");
        match OPSLAG.grootte(&sleutel).await {
            // Anything but what was announced is refused, and goes.
            Some(n) if n != b.bestandsomvang || n > MAX_BYTES as u64 => {
                OPSLAG.wis(&sleutel).await;
                b.status = "geweigerd".into();
            }
            Some(_) => {
                b.status = "beschikbaar".into();
                if let (Ok(endpoint), Some(bytes)) = (
                    std::env::var("OE_BRIEF_DOCUMENTEN"),
                    OPSLAG.haal(&sleutel).await,
                ) {
                    let titel = b.titel.clone().unwrap_or_else(|| b.bestandsnaam.clone());
                    match crate::brieven::kopie_naar_documenten(
                        &endpoint,
                        &b.eigenaar,
                        &titel,
                        &b.bestandsnaam,
                        &b.content_type,
                        &bytes,
                    )
                    .await
                    {
                        Ok(url) => b.informatieobject = Some(url),
                        Err(e) => {
                            tracing::warn!("bestand {id} naar de Documenten API: {}", e.status())
                        }
                    }
                }
            }
            None if Utc::now() > b.verloopt_op => b.status = "verlopen".into(),
            None => {}
        }
        if b.status != "uploadInAfwachting" {
            if let Err(e) = schrijf(&b).await {
                tracing::error!("bestand {id}: {e}");
            }
        }
    }
    Json(weergave(&b)).into_response()
}

fn leest_document(s: &AppState, wie: &openevents_core::Actor, id: &str) -> bool {
    let vraag = serde_json::from_value(json!({ "type": "openevents.document", "pageSize": 1,
        "filter": { "op": "=", "args": [{ "property": "url" }, format!("/bestanden/{id}")] } }));
    vraag
        .ok()
        .and_then(|v| s.register.query(wie, &v).ok())
        .is_some_and(|r| r["results"].as_array().is_some_and(|a| !a.is_empty()))
}

#[derive(Deserialize)]
pub struct Handtekening {
    tot: i64,
    handtekening: String,
}

/// `PUT /bestanden/{id}/inhoud`: the upload without S3, with this server's signed url.
pub async fn zet(Path(id): Path<String>, Query(q): Query<Handtekening>, body: Bytes) -> Response {
    if !geldig(&id) || !klopt("PUT", &eigen(&id), q.tot, &q.handtekening) {
        return fout(
            StatusCode::FORBIDDEN,
            "Forbidden",
            "Deze upload-url is verlopen. Vraag een nieuwe upload-sessie aan.",
        );
    }
    if body.is_empty() || body.len() > MAX_BYTES {
        return fout(
            StatusCode::PAYLOAD_TOO_LARGE,
            "Payload Too Large",
            "Een bestand is 1 byte tot 10 MB.",
        );
    }
    match OPSLAG.zet(&format!("bestanden/{id}"), body.to_vec()).await {
        Ok(()) => StatusCode::OK.into_response(),
        Err(e) => {
            tracing::error!("bestand {id}: {e}");
            fout(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Internal Server Error",
                "Opslaan lukte niet.",
            )
        }
    }
}

/// `GET /bestanden/{id}/inhoud`: the bytes without S3, with this server's signed url.
pub async fn inhoud(Path(id): Path<String>, Query(q): Query<Handtekening>) -> Response {
    if !geldig(&id) || !klopt("GET", &eigen(&id), q.tot, &q.handtekening) {
        return fout(
            StatusCode::FORBIDDEN,
            "Forbidden",
            "Deze link is verlopen. Open het bestand opnieuw vanuit de zaak.",
        );
    }
    let (Some(b), Some(bytes)) = (
        lees(&id).await,
        OPSLAG.haal(&format!("bestanden/{id}")).await,
    ) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let naam = crate::opslag::veilige_naam(&b.bestandsnaam);
    (
        [
            (header::CONTENT_TYPE, b.content_type.clone()),
            (
                header::CONTENT_DISPOSITION,
                format!("inline; filename=\"{naam}\""),
            ),
            (header::CACHE_CONTROL, "private, no-store".into()),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff".into()),
            (
                header::CONTENT_SECURITY_POLICY,
                crate::bijlagen::csp(&b.content_type).into(),
            ),
        ],
        bytes,
    )
        .into_response()
}
