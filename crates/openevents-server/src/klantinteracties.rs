//! The Klantinteracties API (Open Klant 2) as a façade, so that KISS and other apps
//! can use OpenEvents without changing. Mounted at `/klantinteracties/api/v1`.
//!
//! Two modes, chosen per installation (docs/klantinteracties.md):
//! - **ertussen** (`OPENEVENTS_KLANTINTERACTIES_UPSTREAM` set): every call goes on to
//!   Open Klant, and what comes back is also recorded in the register, as events of the
//!   profile `nl.vng.klantinteracties`. The app notices nothing; the register fills up
//!   with everything that passes, and `POST /klantinteracties/import` copies the rest.
//! - **zelf** (no upstream): the same API, served from the register. Then Open Klant
//!   can go.
//!
//! Only what KISS 3.2 uses: the resources below, with their filters, `expand` and
//! page/pageSize. References are stored as `urn:uuid:` subjects, so a resource keeps
//! its uuid when you switch from ertussen to zelf.

use std::collections::HashSet;

use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use openevents_core::{Actor, QueryRequest, RegisterError};
use serde_json::{json, Map, Value};

use crate::{actor, error_response, writer, AppState};

const PROFILE: &str = "nl.vng.klantinteracties";
const SOURCE: &str = "urn:openevents:klantinteracties-api";

/// Where the calls go in mode ertussen.
pub struct Upstream {
    /// Up to and including `/api/v1`.
    pub base: String,
    pub token: String,
    /// Explicitly trusted service accounts with the full authority of this upstream token.
    pub trusted_actors: Vec<String>,
    pub client: reqwest::Client,
}

impl Upstream {
    pub fn from_env() -> Option<Upstream> {
        let base = std::env::var("OPENEVENTS_KLANTINTERACTIES_UPSTREAM")
            .ok()
            .filter(|s| !s.is_empty())?;
        let base = base.trim_end_matches('/');
        let base = if base.ends_with("/api/v1") {
            base.to_string()
        } else {
            format!("{base}/api/v1")
        };
        Some(Upstream {
            base,
            token: std::env::var("OPENEVENTS_KLANTINTERACTIES_UPSTREAM_TOKEN").unwrap_or_default(),
            trusted_actors: std::env::var("OPENEVENTS_KLANTINTERACTIES_UPSTREAM_ACTORS")
                .unwrap_or_default()
                .split(',')
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_owned)
                .collect(),
            client: reqwest::Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .expect("Open Klant client"),
        })
    }
}

// ---------- the resources ----------

/// A list in the other direction: resources of `from` whose `via` points here.
struct Rev {
    name: &'static str,
    from: &'static str,
    via: &'static str,
    /// Whole resources instead of `{uuid, url}`.
    full: bool,
    /// Show the resource that this reference of the found one points at.
    then: Option<&'static str>,
}

/// A filter through another resource: the `take` references of the resources of
/// `from` whose `cond` has the value. `cond` `$id` is the resource itself.
struct Via {
    param: &'static str,
    from: &'static str,
    cond: &'static str,
    cond_ref: bool,
    take: &'static str,
}

struct Res {
    path: &'static str,
    ty: &'static str,
    /// Reference fields and the resource they point at.
    refs: &'static [(&'static str, &'static str)],
    /// Lists of references.
    ref_lists: &'static [(&'static str, &'static str)],
    reverse: &'static [Rev],
    /// Query parameter and the field path it filters on.
    eq: &'static [(&'static str, &'static str)],
    via: &'static [Via],
    /// Lists that are always empty here (not used by KISS).
    empty: &'static [&'static str],
    /// Newest first on this field.
    newest: Option<&'static str>,
}

const RES: &[Res] = &[
    Res {
        path: "partijen",
        ty: "partij",
        refs: &[
            ("voorkeursDigitaalAdres", "digitaleadressen"),
            ("voorkeursRekeningnummer", "rekeningnummers"),
        ],
        ref_lists: &[],
        reverse: &[
            Rev {
                name: "betrokkenen",
                from: "betrokkenen",
                via: "wasPartij",
                full: false,
                then: None,
            },
            Rev {
                name: "digitaleAdressen",
                from: "digitaleadressen",
                via: "verstrektDoorPartij",
                full: false,
                then: None,
            },
            Rev {
                name: "partijIdentificatoren",
                from: "partij-identificatoren",
                via: "identificeerdePartij",
                full: true,
                then: None,
            },
        ],
        eq: &[("soortPartij", "soortPartij"), ("nummer", "nummer")],
        via: &[
            Via {
                param: "partijIdentificator__objectId",
                from: "partij-identificatoren",
                cond: "partijIdentificator.objectId",
                cond_ref: false,
                take: "identificeerdePartij",
            },
            Via {
                param: "partijIdentificator__codeSoortObjectId",
                from: "partij-identificatoren",
                cond: "partijIdentificator.codeSoortObjectId",
                cond_ref: false,
                take: "identificeerdePartij",
            },
            Via {
                param: "partijIdentificator__codeObjecttype",
                from: "partij-identificatoren",
                cond: "partijIdentificator.codeObjecttype",
                cond_ref: false,
                take: "identificeerdePartij",
            },
            Via {
                param: "partijIdentificator__codeRegister",
                from: "partij-identificatoren",
                cond: "partijIdentificator.codeRegister",
                cond_ref: false,
                take: "identificeerdePartij",
            },
        ],
        empty: &["categorieRelaties", "vertegenwoordigden", "rekeningnummers"],
        newest: None,
    },
    Res {
        path: "partij-identificatoren",
        ty: "partij-identificator",
        refs: &[
            ("identificeerdePartij", "partijen"),
            ("subIdentificatorVan", "partij-identificatoren"),
        ],
        ref_lists: &[],
        reverse: &[],
        eq: &[
            (
                "partijIdentificatorObjectId",
                "partijIdentificator.objectId",
            ),
            (
                "partijIdentificatorCodeSoortObjectId",
                "partijIdentificator.codeSoortObjectId",
            ),
            (
                "partijIdentificatorCodeObjecttype",
                "partijIdentificator.codeObjecttype",
            ),
            (
                "partijIdentificatorCodeRegister",
                "partijIdentificator.codeRegister",
            ),
        ],
        via: &[],
        empty: &[],
        newest: None,
    },
    Res {
        path: "digitaleadressen",
        ty: "digitaaladres",
        refs: &[
            ("verstrektDoorBetrokkene", "betrokkenen"),
            ("verstrektDoorPartij", "partijen"),
        ],
        ref_lists: &[],
        reverse: &[],
        eq: &[
            ("adres", "adres"),
            ("soortDigitaalAdres", "soortDigitaalAdres"),
        ],
        via: &[],
        empty: &[],
        newest: None,
    },
    Res {
        path: "betrokkenen",
        ty: "betrokkene",
        refs: &[
            ("wasPartij", "partijen"),
            ("hadKlantcontact", "klantcontacten"),
        ],
        ref_lists: &[],
        reverse: &[Rev {
            name: "digitaleAdressen",
            from: "digitaleadressen",
            via: "verstrektDoorBetrokkene",
            full: false,
            then: None,
        }],
        eq: &[("rol", "rol")],
        via: &[],
        empty: &[],
        newest: None,
    },
    Res {
        path: "klantcontacten",
        ty: "klantcontact",
        refs: &[],
        ref_lists: &[],
        reverse: &[
            Rev {
                name: "hadBetrokkenActoren",
                from: "actorklantcontacten",
                via: "klantcontact",
                full: true,
                then: Some("actor"),
            },
            Rev {
                name: "hadBetrokkenen",
                from: "betrokkenen",
                via: "hadKlantcontact",
                full: false,
                then: None,
            },
            Rev {
                name: "gingOverOnderwerpobjecten",
                from: "onderwerpobjecten",
                via: "klantcontact",
                full: false,
                then: None,
            },
            Rev {
                name: "leiddeTotInterneTaken",
                from: "internetaken",
                via: "aanleidinggevendKlantcontact",
                full: false,
                then: None,
            },
            Rev {
                name: "omvatteBijlagen",
                from: "bijlagen",
                via: "wasBijlageVanKlantcontact",
                full: false,
                then: None,
            },
        ],
        eq: &[("kanaal", "kanaal"), ("nummer", "nummer")],
        via: &[
            Via {
                param: "hadBetrokkene__uuid",
                from: "betrokkenen",
                cond: "$id",
                cond_ref: true,
                take: "hadKlantcontact",
            },
            Via {
                param: "hadBetrokkene__url",
                from: "betrokkenen",
                cond: "$id",
                cond_ref: true,
                take: "hadKlantcontact",
            },
            Via {
                param: "hadBetrokkene__wasPartij__uuid",
                from: "betrokkenen",
                cond: "wasPartij",
                cond_ref: true,
                take: "hadKlantcontact",
            },
            Via {
                param: "hadBetrokkene__wasPartij__url",
                from: "betrokkenen",
                cond: "wasPartij",
                cond_ref: true,
                take: "hadKlantcontact",
            },
            Via {
                param: "onderwerpobject__onderwerpobjectidentificatorObjectId",
                from: "onderwerpobjecten",
                cond: "onderwerpobjectidentificator.objectId",
                cond_ref: false,
                take: "klantcontact",
            },
        ],
        empty: &[],
        newest: Some("plaatsgevondenOp"),
    },
    Res {
        path: "actoren",
        ty: "actor",
        refs: &[],
        ref_lists: &[],
        reverse: &[],
        eq: &[
            ("actoridentificatorObjectId", "actoridentificator.objectId"),
            (
                "actoridentificatorCodeRegister",
                "actoridentificator.codeRegister",
            ),
            (
                "actoridentificatorCodeSoortObjectId",
                "actoridentificator.codeSoortObjectId",
            ),
            (
                "actoridentificatorCodeObjecttype",
                "actoridentificator.codeObjecttype",
            ),
            ("soortActor", "soortActor"),
            ("naam", "naam"),
        ],
        via: &[],
        empty: &[],
        newest: None,
    },
    Res {
        path: "actorklantcontacten",
        ty: "actorklantcontact",
        refs: &[("actor", "actoren"), ("klantcontact", "klantcontacten")],
        ref_lists: &[],
        reverse: &[],
        eq: &[],
        via: &[],
        empty: &[],
        newest: None,
    },
    Res {
        path: "internetaken",
        ty: "internetaak",
        refs: &[("aanleidinggevendKlantcontact", "klantcontacten")],
        ref_lists: &[("toegewezenAanActoren", "actoren")],
        reverse: &[],
        eq: &[("status", "status"), ("nummer", "nummer")],
        via: &[],
        empty: &[],
        newest: Some("toegewezenOp"),
    },
    Res {
        path: "onderwerpobjecten",
        ty: "onderwerpobject",
        refs: &[
            ("klantcontact", "klantcontacten"),
            ("wasKlantcontact", "klantcontacten"),
        ],
        ref_lists: &[],
        reverse: &[],
        eq: &[(
            "onderwerpobjectidentificatorObjectId",
            "onderwerpobjectidentificator.objectId",
        )],
        via: &[],
        empty: &[],
        newest: None,
    },
    Res {
        path: "bijlagen",
        ty: "bijlage",
        refs: &[("wasBijlageVanKlantcontact", "klantcontacten")],
        ref_lists: &[],
        reverse: &[],
        eq: &[],
        via: &[],
        empty: &[],
        newest: None,
    },
];

fn res(path: &str) -> Option<&'static Res> {
    RES.iter().find(|r| r.path == path)
}

fn type_name(r: &Res) -> String {
    format!("{PROFILE}.{}", r.ty)
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/import", post(import))
        .route("/api/v1/{res}", get(list).post(create))
        .route("/api/v1/{res}/{uuid}", get(read).put(update).patch(update))
}

// ---------- ids and urls ----------

fn base(headers: &HeaderMap) -> String {
    let root = std::env::var("OPENEVENTS_PUBLIC_URL")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            let host = headers
                .get("host")
                .and_then(|h| h.to_str().ok())
                .unwrap_or("localhost");
            format!("http://{host}")
        });
    format!("{}/klantinteracties/api/v1", root.trim_end_matches('/'))
}

fn subject(uuid: &str) -> String {
    format!("urn:uuid:{uuid}")
}

/// The uuid from a URL (of any host), a `urn:uuid:` or a bare uuid.
fn uuid_of(s: &str) -> String {
    let s = s.trim_end_matches('/');
    let s = s.strip_prefix("urn:uuid:").unwrap_or(s);
    let s = s.split('?').next().unwrap_or(s);
    s.rsplit('/').next().unwrap_or(s).to_string()
}

fn link(base: &str, path: &str, subj: &str) -> Value {
    let u = uuid_of(subj);
    json!({ "uuid": u, "url": format!("{base}/{path}/{u}") })
}

/// `{uuid}` / `{url}` / a string, as the subject it names.
fn ref_subject(v: &Value) -> Option<String> {
    match v {
        Value::Object(o) => o
            .get("uuid")
            .and_then(|u| u.as_str())
            .or_else(|| o.get("url").and_then(|u| u.as_str()))
            .map(|s| subject(&uuid_of(s))),
        Value::String(s) if !s.is_empty() => Some(subject(&uuid_of(s))),
        _ => None,
    }
}

fn problem(status: StatusCode, title: &str, detail: &str) -> Response {
    (
        status,
        [("content-type", "application/problem+json")],
        Json(json!({ "type": "about:blank", "title": title, "status": status.as_u16(), "detail": detail })),
    )
        .into_response()
}

fn not_found() -> Response {
    problem(StatusCode::NOT_FOUND, "Niet gevonden", "Niet gevonden.")
}

// ---------- between the API's shape and the register's ----------

/// The register's state for a resource in the API's shape: references become
/// subjects; uuid, url, lists in the other direction and `_expand` go.
fn to_state(r: &Res, body: &Value) -> Map<String, Value> {
    let mut out = Map::new();
    let Some(o) = body.as_object() else {
        return out;
    };
    let skip: HashSet<&str> = ["uuid", "url", "_expand"]
        .into_iter()
        .chain(r.reverse.iter().map(|x| x.name))
        .chain(r.empty.iter().copied())
        .collect();
    for (k, v) in o {
        if skip.contains(k.as_str()) {
            continue;
        }
        if r.refs.iter().any(|(f, _)| f == k) {
            out.insert(
                k.clone(),
                ref_subject(v).map(Value::String).unwrap_or(Value::Null),
            );
        } else if r.ref_lists.iter().any(|(f, _)| f == k) {
            let list: Vec<Value> = v
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(ref_subject)
                .map(Value::String)
                .collect();
            out.insert(k.clone(), Value::Array(list));
        } else {
            out.insert(k.clone(), v.clone());
        }
    }
    out
}

/// The resource in the API's shape, without lists in the other direction.
fn render_own(base: &str, r: &Res, rep: &Value) -> Value {
    let subj = rep["_meta"]["subject"].as_str().unwrap_or("");
    let mut o = Map::new();
    o.insert("uuid".into(), json!(uuid_of(subj)));
    o.insert(
        "url".into(),
        json!(format!("{base}/{}/{}", r.path, uuid_of(subj))),
    );
    if let Some(m) = rep.as_object() {
        for (k, v) in m {
            if k == "_meta" || k == "_included" {
                continue;
            }
            if let Some((_, target)) = r.refs.iter().find(|(f, _)| f == k) {
                o.insert(
                    k.clone(),
                    v.as_str()
                        .map(|s| link(base, target, s))
                        .unwrap_or(Value::Null),
                );
            } else if let Some((_, target)) = r.ref_lists.iter().find(|(f, _)| f == k) {
                let list: Vec<Value> = v
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|s| s.as_str().map(|s| link(base, target, s)))
                    .collect();
                o.insert(k.clone(), Value::Array(list));
            } else {
                o.insert(k.clone(), v.clone());
            }
        }
    }
    for (f, _) in r.refs {
        o.entry(f.to_string()).or_insert(Value::Null);
    }
    for f in r.empty {
        o.entry(f.to_string()).or_insert(json!([]));
    }
    let mut v = Value::Object(o);
    vorm(r, &mut v);
    v
}

/// The fields Open Klant always shows, with its empty values, so that an app that
/// reads them finds them here too. Filled in where the resource leaves them out or
/// null; names are computed as Open Klant does.
fn vorm(r: &Res, v: &mut Value) {
    let adres = json!({ "nummeraanduidingId": "", "straatnaam": "", "huisnummer": null,
        "huisnummertoevoeging": "", "postcode": "", "stad": "", "adresregel1": "",
        "adresregel2": "", "adresregel3": "", "land": "" });
    let naam =
        json!({ "voorletters": "", "voornaam": "", "voorvoegselAchternaam": "", "achternaam": "" });
    let defaults = match r.ty {
        "partij" => json!({ "nummer": null, "interneNotitie": "", "indicatieGeheimhouding": false,
            "voorkeurstaal": "", "indicatieActief": true, "bezoekadres": adres,
            "correspondentieadres": adres }),
        "partij-identificator" => json!({ "anderePartijIdentificator": "" }),
        "klantcontact" => json!({ "nummer": null, "referentienummer": null, "reactie": "",
            "indicatieContactGelukt": null, "taal": "", "vertrouwelijk": false, "metadata": {} }),
        "betrokkene" => json!({ "bezoekadres": adres, "correspondentieadres": adres,
            "contactnaam": naam, "rol": "", "organisatienaam": "", "initiator": false }),
        "digitaaladres" => json!({ "isStandaardAdres": false, "omschrijving": "", "referentie": "",
            "verificatieDatum": null }),
        "actor" => json!({ "indicatieActief": true, "actorIdentificatie": null }),
        "internetaak" => {
            json!({ "referentienummer": null, "toelichting": "", "afgehandeldOp": null })
        }
        _ => json!({}),
    };
    let Some(o) = v.as_object_mut() else { return };
    for (k, d) in defaults.as_object().into_iter().flatten() {
        match o.get(k) {
            None | Some(Value::Null) => {
                o.insert(k.clone(), d.clone());
            }
            _ => {}
        }
    }
    let volledig = |c: &Value| {
        ["voornaam", "voorvoegselAchternaam", "achternaam"]
            .iter()
            .filter_map(|k| c[*k].as_str().filter(|s| !s.is_empty()))
            .collect::<Vec<_>>()
            .join(" ")
    };
    match r.ty {
        "partij" if o.get("soortPartij") == Some(&json!("persoon")) => {
            let pi = o.entry("partijIdentificatie").or_insert(json!({}));
            if !pi.is_object() {
                *pi = json!({});
            }
            if pi["contactnaam"].is_null() {
                pi["contactnaam"] = naam.clone();
            }
            pi["volledigeNaam"] = json!(volledig(&pi["contactnaam"]));
        }
        "betrokkene" => {
            let n = volledig(&o["contactnaam"]);
            o.insert("volledigeNaam".into(), json!(n));
        }
        "internetaak" => {
            // Open Klant still shows the first actor under the old single field.
            let first = o
                .get("toegewezenAanActoren")
                .and_then(|l| l.get(0))
                .cloned()
                .unwrap_or(Value::Null);
            o.insert("toegewezenAanActor".into(), first);
        }
        _ => {}
    }
}

// ---------- reading the register ----------

/// All resources of a type that match, following the cursor.
fn query_all(
    state: &AppState,
    actor: &Actor,
    ty: &str,
    filter: Option<Value>,
) -> Result<Vec<Value>, RegisterError> {
    let mut out = Vec::new();
    let mut cursor = None;
    loop {
        let v = state.register.query(
            actor,
            &QueryRequest {
                type_name: ty.into(),
                mine: false,
                about: None,
                filter: filter.clone(),
                fields: None,
                page_size: Some(100),
                cursor: cursor.clone(),
                include: None,
                sort: None,
            },
        )?;
        out.extend(v["results"].as_array().cloned().unwrap_or_default());
        match v["next"].as_str() {
            Some(c) if out.len() < 10_000 => cursor = Some(c.to_string()),
            _ => break,
        }
    }
    Ok(out)
}

fn eq(path: &str, v: Value) -> Value {
    json!({ "op": "=", "args": [ { "property": path }, v ] })
}

/// The resources of `from` whose field `via` points at `subj`.
fn pointing_at(
    state: &AppState,
    actor: &Actor,
    from: &Res,
    via: &str,
    subj: &str,
) -> Result<Vec<Value>, RegisterError> {
    query_all(state, actor, &type_name(from), Some(eq(via, json!(subj))))
}

fn fetch(
    state: &AppState,
    actor: &Actor,
    r: &Res,
    subj: &str,
) -> Result<Option<Value>, RegisterError> {
    match state.register.get_subject(actor, subj) {
        Ok(rep) if rep["_meta"]["type"] == json!(type_name(r)) => Ok(Some(rep)),
        Ok(_) | Err(RegisterError::NotFound) => Ok(None),
        Err(e) => Err(e),
    }
}

/// The resource in the API's shape, with lists in the other direction and what
/// `expand` asks for (dotted paths, as in Open Klant).
fn render(
    state: &AppState,
    actor: &Actor,
    base: &str,
    r: &Res,
    rep: &Value,
    expand: &[String],
) -> Result<Value, RegisterError> {
    let subj = rep["_meta"]["subject"].as_str().unwrap_or("").to_string();
    let mut out = render_own(base, r, rep);
    let mut expanded = Map::new();
    for rev in r.reverse {
        let from = res(rev.from).expect("known resource");
        let found = pointing_at(state, actor, from, rev.via, &subj)?;
        let mut list = Vec::new();
        let mut reps = Vec::new();
        for f in &found {
            let (target, trep) = match rev.then {
                Some(field) => {
                    let Some(s) = f[field].as_str() else { continue };
                    let tr = res(from
                        .refs
                        .iter()
                        .find(|(x, _)| *x == field)
                        .map(|x| x.1)
                        .unwrap_or(""))
                    .expect("known resource");
                    match fetch(state, actor, tr, s)? {
                        Some(t) => (tr, t),
                        None => continue,
                    }
                }
                None => (from, f.clone()),
            };
            list.push(if rev.full {
                render_own(base, target, &trep)
            } else {
                link(
                    base,
                    target.path,
                    trep["_meta"]["subject"].as_str().unwrap_or(""),
                )
            });
            reps.push((target, trep));
        }
        out[rev.name] = Value::Array(list);
        let sub: Vec<String> = sub_expand(expand, rev.name);
        if expand
            .iter()
            .any(|e| e == rev.name || e.starts_with(&format!("{}.", rev.name)))
        {
            let mut l = Vec::new();
            for (t, trep) in &reps {
                l.push(render(state, actor, base, t, trep, &sub)?);
            }
            expanded.insert(rev.name.into(), Value::Array(l));
        }
    }
    for (field, target) in r.refs {
        if !expand
            .iter()
            .any(|e| e == field || e.starts_with(&format!("{field}.")))
        {
            continue;
        }
        let t = res(target).expect("known resource");
        let v = match rep[*field].as_str() {
            Some(s) => match fetch(state, actor, t, s)? {
                Some(trep) => render(state, actor, base, t, &trep, &sub_expand(expand, field))?,
                None => Value::Null,
            },
            None => Value::Null,
        };
        expanded.insert(field.to_string(), v);
    }
    out["_expand"] = Value::Object(expanded);
    Ok(out)
}

/// Writes answer without `_expand`, as Open Klant does.
fn without_expand(mut v: Value) -> Value {
    if let Some(o) = v.as_object_mut() {
        o.remove("_expand");
    }
    v
}

fn sub_expand(expand: &[String], name: &str) -> Vec<String> {
    expand
        .iter()
        .filter_map(|e| e.strip_prefix(&format!("{name}.")).map(String::from))
        .collect()
}

fn expand_param(q: &[(String, String)]) -> Vec<String> {
    q.iter()
        .filter(|(k, _)| k == "expand")
        .flat_map(|(_, v)| v.split(',').map(|s| s.trim().to_string()))
        .filter(|s| !s.is_empty())
        .collect()
}

// ---------- mode ertussen ----------

/// Proxy responses are not filtered by local profile rules. Only explicitly
/// delegated fixed-token systems may use the shared upstream identity.
fn delegated(state: &AppState, headers: &HeaderMap, actor: &Actor) -> bool {
    let Some(up) = &state.klantinteracties else {
        return false;
    };
    let token = headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Token "))
        .map(str::trim);
    token
        .and_then(|t| state.auth.api_tokens.get(t))
        .is_some_and(|a| a.id == actor.id && up.trusted_actors.contains(&a.id))
}

async fn forward(
    state: &AppState,
    method: Method,
    path: &str,
    query: &str,
    body: Option<Bytes>,
) -> Result<(StatusCode, Value), Response> {
    let up = state.klantinteracties.as_ref().expect("mode ertussen");
    let url = if query.is_empty() {
        format!("{}/{path}", up.base)
    } else {
        format!("{}/{path}?{query}", up.base)
    };
    let mut req = up
        .client
        .request(method, &url)
        .header("authorization", format!("Token {}", up.token))
        .header("accept", "application/json");
    if let Some(b) = body {
        req = req.header("content-type", "application/json").body(b);
    }
    let res = req.send().await.map_err(|e| {
        problem(
            StatusCode::BAD_GATEWAY,
            "Open Klant niet bereikbaar",
            &e.to_string(),
        )
    })?;
    let status = StatusCode::from_u16(res.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    let v = res.json::<Value>().await.unwrap_or(Value::Null);
    Ok((status, v))
}

/// Record a resource from Open Klant in the register: create it, or update it when
/// it changed. A failure is logged, not passed on: the app's call did succeed.
async fn mirror(state: &AppState, actor: &Actor, r: &Res, body: &Value) {
    let Some(uuid) = body["uuid"].as_str() else {
        return;
    };
    let subj = subject(uuid);
    let new = Value::Object(to_state(r, body));
    let old = match state.register.load_record(&subj) {
        Ok(rec) => rec.map(|rec| rec.representation()),
        Err(e) => {
            tracing::warn!("klantinteracties: {e}");
            return;
        }
    };
    let (action, commit) = match &old {
        None => (
            "aangemaakt",
            json!({ "resourceId": subj, "type": type_name(r), "resourceData": new }),
        ),
        Some(o) => {
            let mut patch = Map::new();
            for (k, v) in new.as_object().into_iter().flatten() {
                if o.get(k) != Some(v) {
                    patch.insert(k.clone(), v.clone());
                }
            }
            if patch.is_empty() {
                return;
            }
            (
                "gewijzigd",
                json!({ "resourceId": subj, "type": type_name(r), "patch": patch }),
            )
        }
    };
    if let Err(e) = submit(
        state,
        actor,
        r,
        action,
        &subj,
        json!({ "commits": [commit] }),
    )
    .await
    {
        tracing::warn!("klantinteracties: recording {subj} failed: {e:?}");
    }
}

/// Record a resource and whatever it carries along (`_expand`, whole resources in
/// lists such as partijIdentificatoren).
fn mirror_all<'a>(
    state: &'a AppState,
    actor: &'a Actor,
    r: &'static Res,
    body: &'a Value,
) -> std::pin::Pin<Box<dyn std::future::Future<Output = ()> + Send + 'a>> {
    Box::pin(async move {
        mirror(state, actor, r, body).await;
        for rev in r.reverse.iter().filter(|x| x.full) {
            let t = match rev.then {
                Some(f) => res(res(rev.from)
                    .and_then(|x| x.refs.iter().find(|(y, _)| *y == f))
                    .map(|x| x.1)
                    .unwrap_or(""))
                .expect("known resource"),
                None => res(rev.from).expect("known resource"),
            };
            for item in body[rev.name].as_array().into_iter().flatten() {
                mirror_all(state, actor, t, item).await;
            }
        }
        if let Some(ex) = body["_expand"].as_object() {
            for (name, v) in ex {
                let t = r
                    .reverse
                    .iter()
                    .find(|x| x.name == name)
                    .and_then(|x| match x.then {
                        Some(_) => None,
                        None => res(x.from),
                    })
                    .or_else(|| {
                        r.refs
                            .iter()
                            .find(|(f, _)| f == name)
                            .and_then(|(_, t)| res(t))
                    });
                let Some(t) = t else { continue };
                match v {
                    Value::Array(items) => {
                        for item in items {
                            mirror_all(state, actor, t, item).await;
                        }
                    }
                    Value::Object(_) => mirror_all(state, actor, t, v).await,
                    _ => {}
                }
            }
        }
    })
}

async fn submit(
    state: &AppState,
    actor: &Actor,
    r: &Res,
    action: &str,
    subj: &str,
    data: Value,
) -> Result<(), RegisterError> {
    let event = json!({
        "specversion": "1.0",
        "id": uuid::Uuid::now_v7().to_string(),
        "source": SOURCE,
        "type": format!("{}.{action}", type_name(r)),
        "subject": subj,
        "data": data,
    });
    state.register.submit(actor, event).await.map(|_| ())
}

fn query_string(q: &[(String, String)]) -> String {
    q.iter()
        .map(|(k, v)| {
            format!(
                "{}={}",
                crate::notificaties::urlencoding(k),
                crate::notificaties::urlencoding(v)
            )
        })
        .collect::<Vec<_>>()
        .join("&")
}

// ---------- handlers ----------

fn known(path: &str) -> Result<&'static Res, Response> {
    res(path).ok_or_else(not_found)
}

async fn list(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(path): Path<String>,
    Query(q): Query<Vec<(String, String)>>,
) -> Response {
    let actor = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let r = match known(&path) {
        Ok(r) => r,
        Err(e) => return e,
    };
    if state.klantinteracties.is_some() {
        if !delegated(&state, &headers, &actor) {
            return error_response(RegisterError::Forbidden);
        }
        return match forward(&state, Method::GET, &path, &query_string(&q), None).await {
            Ok((status, v)) => {
                if status.is_success() {
                    for item in v["results"].as_array().into_iter().flatten() {
                        mirror_all(&state, &actor, r, item).await;
                    }
                }
                (status, Json(v)).into_response()
            }
            Err(e) => e,
        };
    }
    match list_zelf(&state, &actor, &base(&headers), r, &q) {
        Ok(v) => Json(v).into_response(),
        Err(e) => error_response(e),
    }
}

fn list_zelf(
    state: &AppState,
    actor: &Actor,
    base: &str,
    r: &Res,
    q: &[(String, String)],
) -> Result<Value, RegisterError> {
    let mut conds = Vec::new();
    let mut only: Option<HashSet<String>> = None;
    for (k, v) in q {
        if let Some((_, p)) = r.eq.iter().find(|(param, _)| param == k) {
            conds.push(eq(p, json!(v)));
        } else if let Some((field, _)) = r
            .refs
            .iter()
            .find(|(f, _)| k == &format!("{f}__uuid") || k == &format!("{f}__url"))
        {
            conds.push(eq(field, json!(subject(&uuid_of(v)))));
        } else if let Some(via) = r.via.iter().find(|x| x.param == k) {
            let from = res(via.from).expect("known resource");
            let found: Vec<Value> = if via.cond == "$id" {
                fetch(state, actor, from, &subject(&uuid_of(v)))?
                    .into_iter()
                    .collect()
            } else {
                let val = if via.cond_ref {
                    json!(subject(&uuid_of(v)))
                } else {
                    json!(v)
                };
                query_all(state, actor, &type_name(from), Some(eq(via.cond, val)))?
            };
            let set: HashSet<String> = found
                .iter()
                .filter_map(|f| f[via.take].as_str().map(String::from))
                .collect();
            only = Some(match only {
                None => set,
                Some(o) => o.intersection(&set).cloned().collect(),
            });
        }
    }
    let filter = match conds.len() {
        0 => None,
        1 => conds.pop(),
        _ => Some(json!({ "op": "and", "args": conds })),
    };
    let mut items = query_all(state, actor, &type_name(r), filter)?;
    if let Some(o) = &only {
        items.retain(|i| {
            i["_meta"]["subject"]
                .as_str()
                .is_some_and(|s| o.contains(s))
        });
    }
    if let Some(f) = r.newest {
        items.sort_by(|a, b| b[f].as_str().unwrap_or("").cmp(a[f].as_str().unwrap_or("")));
    }
    let num = |k: &str, d: usize| {
        q.iter()
            .find(|(x, _)| x == k)
            .and_then(|(_, v)| v.parse::<usize>().ok())
            .filter(|n| *n > 0)
            .unwrap_or(d)
    };
    let page = num("page", 1);
    let size = num("pageSize", 100).min(100);
    let count = items.len();
    let expand = expand_param(q);
    let mut results = Vec::new();
    for rep in items.iter().skip((page - 1) * size).take(size) {
        results.push(render(state, actor, base, r, rep, &expand)?);
    }
    let link_to = |p: usize| {
        let mut qq: Vec<(String, String)> =
            q.iter().filter(|(k, _)| k != "page").cloned().collect();
        qq.push(("page".into(), p.to_string()));
        format!("{base}/{}?{}", r.path, query_string(&qq))
    };
    Ok(json!({
        "count": count,
        "next": (page * size < count).then(|| link_to(page + 1)),
        "previous": (page > 1).then(|| link_to(page - 1)),
        "results": results,
    }))
}

async fn read(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((path, uuid)): Path<(String, String)>,
    Query(q): Query<Vec<(String, String)>>,
) -> Response {
    let actor = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let r = match known(&path) {
        Ok(r) => r,
        Err(e) => return e,
    };
    if state.klantinteracties.is_some() {
        if !delegated(&state, &headers, &actor) {
            return error_response(RegisterError::Forbidden);
        }
        let Ok(uuid) = uuid::Uuid::parse_str(&uuid) else {
            return not_found();
        };
        return match forward(
            &state,
            Method::GET,
            &format!("{path}/{uuid}"),
            &query_string(&q),
            None,
        )
        .await
        {
            Ok((status, v)) => {
                if status.is_success() {
                    mirror_all(&state, &actor, r, &v).await;
                }
                (status, Json(v)).into_response()
            }
            Err(e) => e,
        };
    }
    let result = fetch(&state, &actor, r, &subject(&uuid)).and_then(|rep| {
        rep.map(|rep| render(&state, &actor, &base(&headers), r, &rep, &expand_param(&q)))
            .transpose()
    });
    match result {
        Ok(Some(v)) => Json(v).into_response(),
        Ok(None) => not_found(),
        Err(e) => error_response(e),
    }
}

async fn create(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(path): Path<String>,
    body: Bytes,
) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let r = match known(&path) {
        Ok(r) => r,
        Err(e) => return e,
    };
    if state.klantinteracties.is_some() {
        if !delegated(&state, &headers, &actor) {
            return error_response(RegisterError::Forbidden);
        }
        return match forward(&state, Method::POST, &path, "", Some(body)).await {
            Ok((status, v)) => {
                if status.is_success() {
                    mirror_all(&state, &actor, r, &v).await;
                }
                (status, Json(v)).into_response()
            }
            Err(e) => e,
        };
    }
    let Ok(v) = serde_json::from_slice::<Value>(&body) else {
        return problem(
            StatusCode::BAD_REQUEST,
            "Ongeldige invoer",
            "JSON verwacht.",
        );
    };
    let uuid = uuid::Uuid::now_v7().to_string();
    let subj = subject(&uuid);
    let data = to_state(r, &v);
    if let Err(e) = submit(
        &state,
        &actor,
        r,
        "aangemaakt",
        &subj,
        json!({ "commits": [ { "resourceId": subj, "type": type_name(r), "resourceData": data } ] }),
    )
    .await
    {
        return error_response(e);
    }
    let result = fetch(&state, &actor, r, &subj)
        .and_then(|rep| rep.ok_or(RegisterError::NotFound))
        .and_then(|rep| render(&state, &actor, &base(&headers), r, &rep, &[]))
        .map(without_expand);
    match result {
        Ok(v) => (StatusCode::CREATED, Json(v)).into_response(),
        Err(e) => error_response(e),
    }
}

async fn update(
    State(state): State<AppState>,
    method: Method,
    headers: HeaderMap,
    Path((path, uuid)): Path<(String, String)>,
    body: Bytes,
) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let r = match known(&path) {
        Ok(r) => r,
        Err(e) => return e,
    };
    if state.klantinteracties.is_some() {
        if !delegated(&state, &headers, &actor) {
            return error_response(RegisterError::Forbidden);
        }
        let Ok(uuid) = uuid::Uuid::parse_str(&uuid) else {
            return not_found();
        };
        return match forward(&state, method, &format!("{path}/{uuid}"), "", Some(body)).await {
            Ok((status, v)) => {
                if status.is_success() {
                    mirror_all(&state, &actor, r, &v).await;
                }
                (status, Json(v)).into_response()
            }
            Err(e) => e,
        };
    }
    let Ok(v) = serde_json::from_slice::<Value>(&body) else {
        return problem(
            StatusCode::BAD_REQUEST,
            "Ongeldige invoer",
            "JSON verwacht.",
        );
    };
    let subj = subject(&uuid);
    match fetch(&state, &actor, r, &subj) {
        Ok(Some(_)) => {}
        Ok(None) => return not_found(),
        Err(e) => return error_response(e),
    }
    // PUT and PATCH both merge: a PUT that leaves a field out keeps it, as Open Klant
    // does for fields with a default.
    let patch = to_state(r, &v);
    if let Err(e) = submit(
        &state,
        &actor,
        r,
        "gewijzigd",
        &subj,
        json!({ "commits": [ { "resourceId": subj, "type": type_name(r), "patch": patch } ] }),
    )
    .await
    {
        return error_response(e);
    }
    let result = fetch(&state, &actor, r, &subj)
        .and_then(|rep| rep.ok_or(RegisterError::NotFound))
        .and_then(|rep| render(&state, &actor, &base(&headers), r, &rep, &[]))
        .map(without_expand);
    match result {
        Ok(v) => Json(v).into_response(),
        Err(e) => error_response(e),
    }
}

/// `POST /klantinteracties/import` (admin, mode ertussen): copy everything Open Klant
/// has into the register, so that you can switch to zelf.
async fn import(State(state): State<AppState>, headers: HeaderMap) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    if !actor.admin {
        return error_response(RegisterError::Forbidden);
    }
    if state.klantinteracties.is_none() {
        return problem(
            StatusCode::CONFLICT,
            "Geen Open Klant",
            "Importeren kan alleen in de stand ertussen (OPENEVENTS_KLANTINTERACTIES_UPSTREAM).",
        );
    }
    let mut counts = Map::new();
    for r in RES {
        let mut n = 0;
        let mut page = 1;
        loop {
            let q = format!("page={page}&pageSize=100");
            let (status, v) = match forward(&state, Method::GET, r.path, &q, None).await {
                Ok(x) => x,
                Err(e) => return e,
            };
            if !status.is_success() {
                break;
            }
            for item in v["results"].as_array().into_iter().flatten() {
                mirror(&state, &actor, r, item).await;
                n += 1;
            }
            if v["next"].is_null() {
                break;
            }
            page += 1;
        }
        counts.insert(r.path.into(), json!(n));
    }
    Json(json!({ "imported": counts })).into_response()
}
