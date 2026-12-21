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

use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;

use crate::{opslag::OPSLAG, problem, writer, AppState};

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
    id.len() == 32 && id.bytes().all(|b| b.is_ascii_hexdigit())
}

async fn bewaar(headers: &HeaderMap, body: &Bytes) -> Result<(String, String), Response> {
    let soort = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    bewaar_inhoud(soort, body).await
}

/// Store a file that the server itself fetched (from a koppeling) and give its id and
/// type; `/bijlagen/{id}` serves it. The same checks as an upload.
pub async fn bewaar_inhoud(soort: &str, body: &[u8]) -> Result<(String, String), Response> {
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
    let write = async {
        OPSLAG.zet(&format!("bijlagen/{id}"), body.to_vec()).await?;
        OPSLAG
            .zet(&format!("bijlagen/{id}.type"), soort.clone().into_bytes())
            .await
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
    let Some(soort) = OPSLAG
        .haal(&format!("bijlagen/{id}.type"))
        .await
        .and_then(|b| String::from_utf8(b).ok())
    else {
        return StatusCode::NOT_FOUND.into_response();
    };
    // With S3 the browser fetches the bytes there, with a url that holds a few minutes.
    if OPSLAG.is_s3() {
        let url = OPSLAG.download_url(
            &format!("bijlagen/{id}"),
            "",
            &soort,
            &id,
            std::time::Duration::from_secs(300),
        );
        return (
            StatusCode::FOUND,
            [
                (header::LOCATION, url),
                (header::CACHE_CONTROL, "private, max-age=240".into()),
            ],
        )
            .into_response();
    }
    let Some(bytes) = OPSLAG.haal(&format!("bijlagen/{id}")).await else {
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
            (header::CONTENT_SECURITY_POLICY, csp(&soort).into()),
        ],
        bytes,
    )
        .into_response()
}
