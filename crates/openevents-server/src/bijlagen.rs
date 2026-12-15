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

pub async fn upload(State(state): State<AppState>, headers: HeaderMap, body: Bytes) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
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
        return problem(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "Unsupported Media Type",
            &format!("Alleen {}.", TYPES.join(", ")),
            None,
        );
    }
    if body.is_empty() || body.len() > MAX_BYTES {
        return problem(
            StatusCode::PAYLOAD_TOO_LARGE,
            "Payload Too Large",
            "Een bijlage is 1 byte tot 10 MB.",
            None,
        );
    }
    let id = uuid::Uuid::new_v4().simple().to_string();
    let d = dir();
    let write = async {
        tokio::fs::create_dir_all(&d).await?;
        tokio::fs::write(d.join(&id), &body).await?;
        tokio::fs::write(d.join(format!("{id}.type")), &soort).await
    };
    if let Err(e) = write.await {
        tracing::error!("bijlage {id}: {e}");
        return problem(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Internal Server Error",
            "Opslaan lukte niet.",
            None,
        );
    }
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
            (header::CONTENT_TYPE, soort),
            (
                header::CACHE_CONTROL,
                "private, max-age=31536000, immutable".into(),
            ),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff".into()),
        ],
        bytes,
    )
        .into_response()
}
