//! Addresses for the werkplek: find one while typing, or the one at a spot on the map. The
//! server asks the PDOK Locatieserver (BAG), so the browser of a caseworker does not; PDOK
//! sees a text or a spot, never a case or a person. `OPENEVENTS_LOCATIESERVER` sets another
//! base URL, for a test or a local copy.
use crate::{actor, problem, AppState};
use axum::{
    extract::{Query, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{env, sync::LazyLock, time::Duration};

const PDOK: &str = "https://api.pdok.nl/bzk/locatieserver/search/v3_1";

static HTTP: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .expect("http client")
});

#[derive(Deserialize)]
pub struct Vraag {
    q: Option<String>,
    lon: Option<f64>,
    lat: Option<f64>,
}

/// `POINT(5.1 52.1)` as lon and lat.
fn punt(s: &str) -> Option<(f64, f64)> {
    let binnen = s.strip_prefix("POINT(")?.strip_suffix(')')?;
    let (lon, lat) = binnen.split_once(' ')?;
    Some((lon.parse().ok()?, lat.parse().ok()?))
}

fn adressen(antwoord: &Value) -> Vec<Value> {
    antwoord["response"]["docs"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|d| {
            let (lon, lat) = punt(d["centroide_ll"].as_str()?)?;
            Some(json!({ "naam": d["weergavenaam"].as_str()?, "lon": lon, "lat": lat }))
        })
        .collect()
}

pub async fn zoek(State(s): State<AppState>, h: HeaderMap, Query(v): Query<Vraag>) -> Response {
    if let Err(r) = actor(&s, &h).await {
        return r;
    }
    let basis = env::var("OPENEVENTS_LOCATIESERVER").unwrap_or_else(|_| PDOK.into());
    let basis = basis.trim_end_matches('/');
    let verzoek = match (v.q.as_deref().map(str::trim), v.lon, v.lat) {
        (Some(q), _, _) if q.chars().count() >= 3 && q.chars().count() <= 200 => {
            HTTP.get(format!("{basis}/free")).query(&[
                ("q", q),
                ("fq", "type:adres"),
                ("rows", "6"),
                ("fl", "weergavenaam,centroide_ll"),
            ])
        }
        (None, Some(lon), Some(lat)) if lon.abs() <= 180.0 && lat.abs() <= 90.0 => HTTP
            .get(format!("{basis}/reverse"))
            .query(&[("lon", lon.to_string()), ("lat", lat.to_string())])
            .query(&[
                ("type", "adres"),
                ("rows", "1"),
                ("fl", "weergavenaam,centroide_ll"),
            ]),
        _ => return Json(json!({ "adressen": [] })).into_response(),
    };
    let antwoord = async {
        verzoek
            .send()
            .await?
            .error_for_status()?
            .json::<Value>()
            .await
    };
    match antwoord.await {
        Ok(a) => Json(json!({ "adressen": adressen(&a) })).into_response(),
        Err(e) => {
            tracing::warn!("locatieserver: {e}");
            problem(
                StatusCode::BAD_GATEWAY,
                "Bad Gateway",
                "Adressen zoeken lukt nu niet. Typ het adres zelf.",
                None,
            )
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn een_antwoord_van_pdok_wordt_naam_en_plek() {
        let a = json!({"response":{"docs":[
            {"weergavenaam":"Demoplein 1, 1234AB Demodam","centroide_ll":"POINT(5.10120 52.10030)"},
            {"weergavenaam":"zonder plek"}]}});
        assert_eq!(
            adressen(&a),
            vec![json!({"naam":"Demoplein 1, 1234AB Demodam","lon":5.1012,"lat":52.1003})]
        );
    }
}
