//! Bijlagen: files (photos, PDFs) that a handeling refers to by URL.
//!
//! `POST /bijlagen` with the raw bytes and a `Content-Type` stores the file and
//! returns `{ url, type, grootte }`; the handeling then carries that URL (for example
//! in `fotos` of a melding). `GET /bijlagen/{id}` serves it. The id is random and
//! unguessable, so the URL is the capability: whoever may read the zaak sees the URL.
//!
//! Experiment, not a Documenten API: no metadata, no versions, no retention yet. In
//! the VNG API Lab a bijlage is a reference to an informatieobject in the Documenten
//! API; this endpoint stands in for that until OpenEvents has one.
//!
//! Files live in `OPENEVENTS_BIJLAGEN` (default `<OPENEVENTS_DATA>/bijlagen`).

use std::path::PathBuf;

use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;

use crate::{problem, writer, AppState};

/// At most 10 MB per file.
pub const MAX_BYTES: usize = 10 * 1024 * 1024;

const TYPES: &[&str] = &[
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "application/pdf",
    "video/mp4",
    "text/plain",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.oasis.opendocument.text",
];

fn dir() -> PathBuf {
    std::env::var("OPENEVENTS_BIJLAGEN")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            PathBuf::from(std::env::var("OPENEVENTS_DATA").unwrap_or_else(|_| "data".into()))
                .join("bijlagen")
        })
}

fn valid_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Checks and stores a file; the id, or the answer to give.
async fn bewaar(headers: &HeaderMap, body: &Bytes) -> Result<(String, String), Response> {
    let soort = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|v| {
            v.split(';')
                .next()
                .unwrap_or("")
                .trim()
                .to_ascii_lowercase()
        })
        .unwrap_or_default();
    if !TYPES.contains(&soort.as_str()) {
        return Err(problem(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "Unsupported Media Type",
            "Dit soort bestand kan niet: alleen foto's, PDF, Word, Excel, OpenDocument, tekst en mp4.",
            None,
        ));
    }
    if body.is_empty() || body.len() > MAX_BYTES {
        return Err(problem(
            StatusCode::PAYLOAD_TOO_LARGE,
            "Payload Too Large",
            "Een bijlage is 1 byte tot 10 MB.",
            None,
        ));
    }
    let id = uuid::Uuid::new_v4().simple().to_string();
    let d = dir();
    let write = async {
        tokio::fs::create_dir_all(&d).await?;
        tokio::fs::write(d.join(&id), body).await?;
        tokio::fs::write(d.join(format!("{id}.type")), &soort).await
    };
    if let Err(e) = write.await {
        tracing::error!("bijlage {id}: {e}");
        return Err(problem(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Internal Server Error",
            "Opslaan lukte niet.",
            None,
        ));
    }
    Ok((id, soort))
}

pub async fn upload(State(state): State<AppState>, headers: HeaderMap, body: Bytes) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let (id, soort) = match bewaar(&headers, &body).await {
        Ok(x) => x,
        Err(r) => return r,
    };
    tracing::info!(actor = %actor.id, id, bytes = body.len(), "bijlage");
    (
        StatusCode::CREATED,
        Json(json!({ "url": format!("/bijlagen/{id}"), "type": soort, "grootte": body.len() })),
    )
        .into_response()
}

pub async fn download(Path(id): Path<String>) -> Response {
    if !valid_id(&id) {
        return StatusCode::NOT_FOUND.into_response();
    }
    let d = dir();
    let (Ok(bytes), Ok(soort)) = (
        tokio::fs::read(d.join(&id)).await,
        tokio::fs::read_to_string(d.join(format!("{id}.type"))).await,
    ) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    (
        [
            (header::CONTENT_TYPE, soort.clone()),
            (
                header::CACHE_CONTROL,
                "private, max-age=31536000, immutable".into(),
            ),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff".into()),
            // An upload is someone's file: it runs nothing and loads nothing. Not for a
            // PDF: the browser shows no PDF in a sandbox; there only no other site may frame it.
            (
                header::CONTENT_SECURITY_POLICY,
                if soort == "application/pdf" { "frame-ancestors 'self'" } else { "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'" }.into(),
            ),
        ],
        bytes,
    )
        .into_response()
}

#[derive(serde::Deserialize)]
pub struct Document {
    titel: String,
    bestandsnaam: Option<String>,
}

/// A document for a case, by a caseworker: stored as a bijlage and, when the Documenten API
/// is set up (`OE_BRIEF_DOCUMENTEN` and the rest, as for letters), copied there too. The
/// answer is the input of `openevents.document.toegevoegd`, which decides who may add it.
pub async fn document(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Query(q): axum::extract::Query<Document>,
    body: Bytes,
) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    if !["medewerker", "kcc"].contains(&actor.claims["rol"].as_str().unwrap_or_default()) {
        return problem(
            StatusCode::FORBIDDEN,
            "Forbidden",
            "Alleen voor medewerkers.",
            None,
        );
    }
    let (id, soort) = match bewaar(&headers, &body).await {
        Ok(x) => x,
        Err(r) => return r,
    };
    let naam = q.bestandsnaam.unwrap_or_else(|| q.titel.clone());
    let mut uit = json!({ "titel": q.titel, "bestandsnaam": naam, "formaat": soort,
        "grootte": body.len(), "url": format!("/bijlagen/{id}") });
    if let Ok(endpoint) = std::env::var("OE_BRIEF_DOCUMENTEN") {
        match crate::brieven::kopie_naar_documenten(
            &endpoint, &actor.id, &q.titel, &naam, &soort, &body,
        )
        .await
        {
            Ok(url) => uit["informatieobject"] = json!(url),
            Err(_) => {
                return problem(
                    StatusCode::BAD_GATEWAY,
                    "Bad Gateway",
                    "De Documenten API nam het document niet aan. Probeer het later opnieuw.",
                    None,
                )
            }
        }
    }
    tracing::info!(actor = %actor.id, id, bytes = body.len(), "document");
    (StatusCode::CREATED, Json(uit)).into_response()
}
