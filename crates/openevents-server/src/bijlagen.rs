//! Bijlagen: files (photos, PDFs) that a handeling refers to by URL.
//!
//! `POST /bijlagen` with the raw bytes and a `Content-Type` stores the file and
//! returns `{ url, type, grootte }`; the handeling then carries that URL (for example
//! in `fotos` of a melding). `GET /bijlagen/{id}` serves it to who may read a resource that
//! refers to it, in a field they see; before that, only to who uploaded it. Knowing the URL
//! is not enough. A browser cannot send a token with an `<img>`: it asks for the record
//! with `Accept: application/json` and gets a `downloadUrl` that works for five minutes.
//!
//! Experiment, not a Documenten API: no metadata, no versions, no retention yet. In
//! the VNG API Lab a bijlage is a reference to an informatieobject in the Documenten
//! API; this endpoint stands in for that until OpenEvents has one.
//!
//! Files live in `OPENEVENTS_BIJLAGEN` (default `<OPENEVENTS_DATA>/bijlagen`).

use axum::body::Bytes;
use std::time::Duration;

use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;

use openevents_core::Actor;

use crate::{
    actor,
    bestanden::Handtekening,
    opslag::{klopt, OPSLAG},
    problem, writer, AppState,
};

const DOWNLOAD: Duration = Duration::from_secs(5 * 60);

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

pub fn toegestaan(soort: &str) -> bool {
    TYPES.contains(&soort)
}

/// What an uploaded file may do in the browser: nothing. Not for a PDF: the browser shows
/// no PDF in a sandbox; there only no other site may frame it.
pub fn csp(soort: &str) -> &'static str {
    if soort == "application/pdf" {
        "frame-ancestors 'self'"
    } else {
        "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'"
    }
}

fn valid_id(id: &str) -> bool {
    openevents_core::bijlage::is_url(&format!("/bijlagen/{id}"))
}

/// Store a file, uploaded by `van` or fetched by the server itself from a koppeling, and
/// give its url and type.
pub async fn bewaar(
    state: &AppState,
    van: &Actor,
    soort: &str,
    body: &[u8],
) -> Result<(String, String), Response> {
    let soort = soort
        .split(';')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    if !toegestaan(&soort) {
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
    let url = format!("/bijlagen/{id}");
    let write = async {
        OPSLAG.zet(&format!("bijlagen/{id}"), body.to_vec()).await?;
        OPSLAG
            .zet(&format!("bijlagen/{id}.type"), soort.clone().into_bytes())
            .await?;
        state
            .register
            .bijlage_van(&url, van)
            .map_err(|e| e.to_string())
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
    Ok((url, soort))
}

pub async fn upload(State(state): State<AppState>, headers: HeaderMap, body: Bytes) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let soort = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    let (url, soort) = match bewaar(&state, &actor, soort, &body).await {
        Ok(x) => x,
        Err(r) => return r,
    };
    tracing::info!(actor = %actor.id, url, bytes = body.len(), "bijlage");
    (
        StatusCode::CREATED,
        Json(json!({ "url": url, "type": soort, "grootte": body.len() })),
    )
        .into_response()
}

async fn soort_van(id: &str) -> Option<String> {
    let b = OPSLAG.haal(&format!("bijlagen/{id}.type")).await?;
    String::from_utf8(b).ok()
}

/// `GET /bijlagen/{id}`: the bytes, or with `Accept: application/json` the record with a
/// `downloadUrl`. A file that is not there and one you may not read look the same.
pub async fn download(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    let wie = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let niet = || {
        problem(
            StatusCode::NOT_FOUND,
            "Not Found",
            "Deze bijlage is er niet, of u mag haar niet lezen.",
            None,
        )
    };
    let url = format!("/bijlagen/{id}");
    if !valid_id(&id) || !state.register.may_read_bijlage(&url, &wie).unwrap_or(false) {
        return niet();
    }
    let Some(soort) = soort_van(&id).await else {
        return niet();
    };
    let kort = || {
        OPSLAG.download_url(
            &format!("bijlagen/{id}"),
            &format!("{url}/inhoud"),
            &soort,
            &id,
            DOWNLOAD,
        )
    };
    let json = headers
        .get(header::ACCEPT)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.contains("application/json"));
    if json {
        return (
            [(header::CACHE_CONTROL, "private, no-store")],
            Json(json!({ "url": url, "type": soort, "downloadUrl": kort() })),
        )
            .into_response();
    }
    // With S3 the client fetches the bytes there.
    if OPSLAG.is_s3() {
        return (
            StatusCode::FOUND,
            [
                (header::LOCATION, kort()),
                (header::CACHE_CONTROL, "private, no-store".into()),
            ],
        )
            .into_response();
    }
    bytes(&id, soort).await
}

/// `GET /bijlagen/{id}/inhoud`: the bytes without S3, with this server's signed url.
pub async fn inhoud(Path(id): Path<String>, Query(q): Query<Handtekening>) -> Response {
    if !valid_id(&id)
        || !klopt(
            "GET",
            &format!("/bijlagen/{id}/inhoud"),
            q.tot,
            &q.handtekening,
        )
    {
        return problem(
            StatusCode::FORBIDDEN,
            "Forbidden",
            "Deze link is verlopen. Open de bijlage opnieuw vanuit de zaak.",
            None,
        );
    }
    match soort_van(&id).await {
        Some(soort) => bytes(&id, soort).await,
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn bytes(id: &str, soort: String) -> Response {
    let Some(bytes) = OPSLAG.haal(&format!("bijlagen/{id}")).await else {
        return StatusCode::NOT_FOUND.into_response();
    };
    (
        [
            (header::CONTENT_TYPE, soort.clone()),
            (header::CACHE_CONTROL, "private, no-store".into()),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff".into()),
            (header::CONTENT_SECURITY_POLICY, csp(&soort).into()),
        ],
        bytes,
    )
        .into_response()
}
