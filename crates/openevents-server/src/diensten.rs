//! Dienstdefinities uit `diensten/` voor de werkplek: blueprint, doelbindingen, juridische
//! context en bouwblokken, zodat de flow van een dienst te bekijken is. Alleen lezen;
//! de bestanden zijn definities, geen persoonsgegevens.
use crate::{problem, AppState};
use axum::{extract::Path, http::StatusCode, response::Response, routing::get, Json, Router};
use serde_json::{json, Value};
use std::{env, path::PathBuf};
use tokio::fs;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/diensten", get(lijst))
        .route("/diensten/{id}", get(dienst))
}

fn map() -> PathBuf {
    env::var("OPENEVENTS_DIENSTEN")
        .unwrap_or_else(|_| "diensten".into())
        .into()
}

async fn lees(pad: PathBuf) -> Option<Value> {
    serde_json::from_slice(&fs::read(pad).await.ok()?).ok()
}

/// Een id is een mapnaam: kleine letters, cijfers en streepjes.
fn geldig(id: &str) -> bool {
    !id.is_empty()
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

async fn lijst() -> Response {
    let mut uit = vec![];
    if let Ok(mut dir) = fs::read_dir(map()).await {
        while let Ok(Some(e)) = dir.next_entry().await {
            let id = e.file_name().to_string_lossy().to_string();
            if !geldig(&id) {
                continue;
            }
            let Some(b) = lees(e.path().join("blueprint.json")).await else {
                continue;
            };
            uit.push(json!({
                "id": id,
                "titel": b["titel"],
                "versie": b["versie"],
                "status": b["status"],
                "profiel": b["profiel"],
                "fasen": b["fasen"],
                "stappen": b["stappen"].as_array().map_or(0, |s| s.len()),
            }));
        }
    }
    uit.sort_by(|a, b| a["titel"].as_str().cmp(&b["titel"].as_str()));
    axum::response::IntoResponse::into_response(Json(json!({ "diensten": uit })))
}

async fn dienst(Path(id): Path<String>) -> Response {
    let dir = map().join(&id);
    let blueprint = match geldig(&id) {
        true => lees(dir.join("blueprint.json")).await,
        false => None,
    };
    let Some(blueprint) = blueprint else {
        return problem(StatusCode::NOT_FOUND, "Onbekende dienst", &id, None);
    };
    axum::response::IntoResponse::into_response(Json(json!({
        "id": id,
        "blueprint": blueprint,
        "doelbindingen": lees(dir.join("doelbindingen.json")).await,
        "juridisch": lees(dir.join("juridisch.json")).await,
        "bouwblokken": lees(map().join("bouwblokken.json")).await,
        "categorieen": lees(map().join("gegevenscategorieen.json")).await,
    })))
}
