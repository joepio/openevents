//! A fictional BRP, for tests and demos. It speaks BRP API Personen 2.7.0 as published
//! by RvIG (`spec/`), only for `RaadpleegMetBurgerservicenummer`, over six invented
//! people. What it copies from the real thing is what a client gets wrong: `fields` is
//! required and checked, a client only gets the fields it is authorised for, and some
//! facts (geheimhouding, opschorting, in onderzoek) come along without being asked.

use std::collections::BTreeMap;
use std::sync::{Arc, LazyLock};

use axum::body::Bytes;
use axum::extract::State;
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::{routing::post, Router};
use serde_json::{json, Map, Value};

pub const PAD: &str = "/haalcentraal/api/brp/personen";
/// The key of the demo client. Fictional, and only accepted by this fictional service.
pub const SLEUTEL: &str = "fictieve-sleutel-demodam";
/// What Demodam may ask, as its fictional autorisatiebesluit says it.
pub const AUTORISATIE: &[&str] = &["adressering", "leeftijd", "naam.volledigeNaam"];

pub static SPEC: LazyLock<Value> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../spec/brp-api-personen-2.7.0.json")).expect("spec")
});
static PERSONEN: LazyLock<Vec<Value>> =
    LazyLock::new(|| serde_json::from_str(include_str!("personen.json")).expect("personen.json"));

/// Delivered without asking; asking for one of these is a 400.
const AUTOMATISCH: &[&str] = &[
    "inOnderzoek",
    "geheimhoudingPersoonsgegevens",
    "opschortingBijhouding",
    "rni",
    "verificatie",
];

fn volg(schema: &Value) -> &Value {
    match schema["$ref"].as_str() {
        Some(r) => volg(SPEC.pointer(&r[1..]).expect("$ref in spec")),
        None => schema,
    }
}
/// The schema of a property, also through arrays, `allOf` and the variants of a
/// polymorphic type (verblijfplaats, datum).
fn eigenschap<'a>(schema: &'a Value, naam: &str, varianten: bool) -> Option<&'a Value> {
    let s = volg(schema);
    if s.get("items").is_some() {
        return eigenschap(&s["items"], naam, true);
    }
    if let Some(p) = s["properties"].get(naam) {
        return Some(p);
    }
    let delen = s["allOf"].as_array().into_iter().flatten();
    if let Some(p) = delen.clone().find_map(|d| eigenschap(d, naam, false)) {
        return Some(p);
    }
    if !varianten {
        return None;
    }
    s["discriminator"]["mapping"]
        .as_object()?
        .values()
        .filter_map(|r| SPEC.pointer(r.as_str()?.get(1..)?))
        .find_map(|v| eigenschap(v, naam, false))
}
/// May this path be in `fields`? It must exist in the official schema of a Persoon.
pub fn veld_bestaat(pad: &str) -> bool {
    let mut schema = &SPEC["components"]["schemas"]["Persoon"];
    for deel in pad.split('.') {
        if AUTOMATISCH.contains(&deel) {
            return false;
        }
        match eigenschap(schema, deel, true) {
            Some(s) => schema = s,
            None => return false,
        }
    }
    true
}

/// The requested paths as a tree; an empty branch means everything below it.
#[derive(Default)]
struct Keuze(BTreeMap<String, Keuze>);
impl Keuze {
    fn van<'a>(velden: impl IntoIterator<Item = &'a str>) -> Keuze {
        let mut k = Keuze::default();
        for pad in velden {
            let mut hier = &mut k;
            for deel in pad.split('.') {
                hier = hier.0.entry(deel.into()).or_default();
            }
        }
        k
    }
    fn snij(&self, v: &Value) -> Value {
        match v {
            _ if self.0.is_empty() => v.clone(),
            Value::Array(a) => a.iter().map(|x| self.snij(x)).collect(),
            Value::Object(o) => {
                let mut uit = Map::new();
                for (naam, waarde) in o {
                    if let Some(k) = self.0.get(naam) {
                        uit.insert(naam.clone(), k.snij(waarde));
                    } else if naam == "type"
                        || (naam == "indicatieVastgesteldVerblijftNietOpAdres"
                            && self.0.keys().any(|k| k.starts_with("adresregel")))
                    {
                        uit.insert(naam.clone(), waarde.clone());
                    } else if naam == "inOnderzoek" {
                        // Only for the fields that were asked, with the dates.
                        let deel: Map<String, Value> = waarde
                            .as_object()
                            .into_iter()
                            .flatten()
                            .filter(|(k, _)| {
                                self.0.contains_key(*k) || k.starts_with("datumIngang")
                            })
                            .map(|(k, v)| (k.clone(), v.clone()))
                            .collect();
                        if deel.keys().any(|k| !k.starts_with("datumIngang")) {
                            uit.insert(naam.clone(), Value::Object(deel));
                        }
                    }
                }
                Value::Object(uit)
            }
            _ => v.clone(),
        }
    }
}

fn fout(status: StatusCode, title: &str, detail: &str, code: &str, params: Vec<Value>) -> Response {
    let mut body = json!({
        "type": format!("https://datatracker.ietf.org/doc/html/rfc7231#section-6.5.{}",
            if status == StatusCode::FORBIDDEN { 3 } else { 1 }),
        "title": title, "status": status.as_u16(), "detail": detail, "code": code, "instance": PAD,
    });
    if !params.is_empty() {
        body["invalidParams"] = json!(params);
    }
    (
        status,
        [(header::CONTENT_TYPE, "application/problem+json")],
        body.to_string(),
    )
        .into_response()
}
fn parameters(params: Vec<Value>) -> Response {
    let mut namen: Vec<&str> = params.iter().filter_map(|p| p["name"].as_str()).collect();
    namen.dedup();
    let detail = format!("De foutieve parameter(s) zijn: {}.", namen.join(", "));
    fout(
        StatusCode::BAD_REQUEST,
        "Een of meerdere parameters zijn niet correct.",
        &detail,
        "paramsValidation",
        params,
    )
}
fn param(code: &str, name: &str, reason: &str) -> Value {
    json!({ "code": code, "name": name, "reason": reason })
}
/// A required list of strings, with the errors the official feature files describe.
fn lijst<'a>(
    body: &'a Value,
    naam: &str,
    max: usize,
    fouten: &mut Vec<Value>,
) -> Vec<(usize, &'a str)> {
    let v = &body[naam];
    match v.as_array() {
        _ if v.is_null() => fouten.push(param("required", naam, "Parameter is verplicht.")),
        None => fouten.push(param("array", naam, "Parameter is geen array.")),
        Some(a) if a.is_empty() => {
            fouten.push(param("minItems", naam, "Array bevat minder dan 1 items."))
        }
        Some(a) if a.len() > max => fouten.push(param(
            "maxItems",
            naam,
            &format!("Array bevat meer dan {max} items."),
        )),
        Some(a) => {
            return a
                .iter()
                .map(|x| x.as_str().unwrap_or_default())
                .enumerate()
                .collect()
        }
    }
    vec![]
}

struct Proef {
    sleutel: String,
    autorisatie: Vec<String>,
}
/// The service, for one client with this key and these authorised fields (a group
/// covers what is below it).
pub fn router(sleutel: &str, autorisatie: &[&str]) -> Router {
    let proef = Proef {
        sleutel: sleutel.into(),
        autorisatie: autorisatie.iter().map(|s| s.to_string()).collect(),
    };
    Router::new()
        .route(PAD, post(personen))
        .with_state(Arc::new(proef))
}
async fn personen(State(p): State<Arc<Proef>>, headers: HeaderMap, body: Bytes) -> Response {
    if headers.get("x-api-key").and_then(|h| h.to_str().ok()) != Some(&p.sleutel) {
        return fout(
            StatusCode::UNAUTHORIZED,
            "Niet correct geauthenticeerd.",
            "",
            "authentication",
            vec![],
        );
    }
    let body: Value = serde_json::from_slice(&body).unwrap_or_default();
    let mut fouten = vec![];
    if body["type"] != "RaadpleegMetBurgerservicenummer" {
        let (code, reden) = match body["type"].as_str() {
            None => ("required", "Parameter is verplicht."),
            Some(_) => ("value", "Waarde wordt in deze proef niet ondersteund."),
        };
        return parameters(vec![param(code, "type", reden)]);
    }
    let bsns = lijst(&body, "burgerservicenummer", 20, &mut fouten);
    for (i, bsn) in &bsns {
        if bsn.len() != 9 || !bsn.bytes().all(|b| b.is_ascii_digit()) {
            fouten.push(param(
                "pattern",
                &format!("burgerservicenummer[{i}]"),
                "Waarde voldoet niet aan patroon ^[0-9]{9}$.",
            ));
        }
    }
    let velden = lijst(&body, "fields", 130, &mut fouten);
    for (i, veld) in &velden {
        if !veld_bestaat(veld) {
            fouten.push(param(
                "fields",
                &format!("fields[{i}]"),
                "Parameter bevat een niet bestaande veldnaam.",
            ));
        }
    }
    if !fouten.is_empty() {
        return parameters(fouten);
    }
    let mag = |veld: &str| {
        p.autorisatie
            .iter()
            .any(|a| veld == a || veld.starts_with(&format!("{a}.")))
    };
    if !velden.iter().all(|(_, v)| mag(v)) {
        return fout(
            StatusCode::FORBIDDEN,
            "U bent niet geautoriseerd voor deze operatie.",
            "U bent niet geautoriseerd voor een of meer gevraagde velden.",
            "autorisation",
            vec![],
        );
    }
    let keuze = Keuze::van(velden.iter().map(|(_, v)| *v));
    let gevonden: Vec<Value> = PERSONEN
        .iter()
        .filter(|x| bsns.iter().any(|(_, b)| x["burgerservicenummer"] == *b))
        .map(|x| {
            let mut uit = keuze.snij(x);
            for naam in ["geheimhoudingPersoonsgegevens", "opschortingBijhouding"] {
                if let Some(v) = x.get(naam) {
                    uit[naam] = v.clone();
                }
            }
            uit
        })
        .collect();
    axum::Json(json!({ "type": "RaadpleegMetBurgerservicenummer", "personen": gevonden }))
        .into_response()
}
