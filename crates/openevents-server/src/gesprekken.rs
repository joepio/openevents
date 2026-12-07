//! The MijnGesprekken API (VNG API Lab, `apis/rest/gesprekken/next.yaml`) as a thin
//! layer over the register: every read is a `/query`, every write is one handeling of
//! the profile `nl.vng.gesprekken`. The register's rules decide who sees and does what.
//!
//! Mounted at `/gesprekken/api/v1`:
//! - `GET /gesprekken` (filters, newest first, `laatsteBijdrage`, `Feed-Cursor`)
//! - `GET /gesprekken/{uuid}` (with deelnames and bijdragen)
//! - `POST /gesprekken` (gesprek, ontvangers and eerste bijdrage in one event)
//! - `POST /gesprekken/{uuid}/eindigen`
//! - `POST /gespreksbijdragen`
//! - `POST /gespreksdeelnames`
//!
//! Not yet: gelezen, redigeren, deelname eindigen and the contract's own `/events`
//! (the register's `/events` carries the same changes under the profile's types).
//! See docs/gesprekken.md.

#![allow(clippy::result_large_err)] // handlers return a ready Response as the error

use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use openevents_core::{Actor, Include, QueryRequest, SortKey};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{actor, error_response, writer, AppState};

const GESPREK: &str = "nl.vng.gesprekken.gesprek";
const BIJDRAGE: &str = "nl.vng.gesprekken.bijdrage";
const SOURCE: &str = "urn:openevents:gesprekken-api";

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/gesprekken", get(list).post(create))
        .route("/gesprekken/{uuid}", get(read))
        .route("/gesprekken/{uuid}/eindigen", post(eindigen))
        .route("/gespreksbijdragen", post(bijdrage))
        .route("/gespreksdeelnames", post(deelname))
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
    format!("{}/gesprekken/api/v1", root.trim_end_matches('/'))
}

/// `urn:uuid:X` is the subject of the resource with uuid X.
fn subject(uuid: &str) -> String {
    format!("urn:uuid:{uuid}")
}

/// The uuid from a URL of this API, a `urn:uuid:` or a bare uuid.
fn uuid_of(s: &str) -> &str {
    let s = s.trim_end_matches('/');
    let s = s.strip_prefix("urn:uuid:").unwrap_or(s);
    s.rsplit('/').next().unwrap_or(s)
}

fn url(base: &str, kind: &str, subject: &str) -> String {
    format!("{base}/{kind}/{}", uuid_of(subject))
}

/// The deelnames of a gesprek, each with a uuid: its own, or one derived from the
/// gesprek and its place in the list (stable, since deelnames are only appended).
fn deelnames(gesprek_subject: &str, state: &Value) -> Vec<Value> {
    state["gespreksdeelnames"]
        .as_array()
        .map(|l| {
            l.iter()
                .enumerate()
                .map(|(i, d)| {
                    let mut d = d.clone();
                    if d["uuid"].as_str().is_none() {
                        let id = uuid::Uuid::new_v5(
                            &uuid::Uuid::NAMESPACE_URL,
                            format!("{gesprek_subject}#{i}").as_bytes(),
                        );
                        d["uuid"] = json!(id.to_string());
                    }
                    d
                })
                .collect()
        })
        .unwrap_or_default()
}

/// The deelname of an actor id (as partij or as actor).
fn deelname_of<'a>(list: &'a [Value], actor_id: &str) -> Option<&'a Value> {
    list.iter()
        .find(|d| d["partij"].as_str() == Some(actor_id) || d["actor"].as_str() == Some(actor_id))
}

// ---------- representations ----------

fn gesprek_json(base: &str, rep: &Value) -> Value {
    let s = rep["_meta"]["subject"].as_str().unwrap_or("");
    let uuid = uuid_of(s);
    let mut out = json!({
        "uuid": uuid,
        "url": url(base, "gesprekken", s),
        "referentie": rep.get("referentie").cloned()
            .unwrap_or_else(|| json!(format!("G-{}", &uuid[..uuid.len().min(8)]))),
    });
    for f in [
        "gespreksonderwerp",
        "aanleidingZaak",
        "aanleidingThema",
        "aanleidingProductDienst",
        "aanleidingAgendaAfspraak",
        "aanleidingPlan",
        "aanvangsmomentGesprek",
        "momentEindeGesprek",
        "contactmoment",
    ] {
        out[f] = rep.get(f).cloned().unwrap_or(Value::Null);
    }
    out
}

fn deelname_json(base: &str, gesprek: &str, aanvang: &Value, d: &Value) -> Value {
    json!({
        "uuid": d["uuid"],
        "url": format!("{base}/gespreksdeelnames/{}", d["uuid"].as_str().unwrap_or("")),
        "gesprek": url(base, "gesprekken", gesprek),
        "type": d["type"],
        "partij": d.get("partij").cloned().unwrap_or(Value::Null),
        "actor": d.get("actor").cloned().unwrap_or(Value::Null),
        "naam": d["naam"],
        "namens": d.get("namens").cloned().unwrap_or(Value::Null),
        "aanvangsmomentDeelname": d.get("aanvangsmomentDeelname").cloned().unwrap_or_else(|| aanvang.clone()),
        "momentEindeDeelname": d.get("momentEindeDeelname").cloned().unwrap_or(Value::Null),
    })
}

/// The verzender is the deelname of the actor who wrote the bijdrage.
fn verzender(base: &str, list: &[Value], actor_id: &str) -> Value {
    match deelname_of(list, actor_id) {
        Some(d) => json!(format!(
            "{base}/gespreksdeelnames/{}",
            d["uuid"].as_str().unwrap_or("")
        )),
        None => json!(actor_id),
    }
}

fn bijdrage_json(base: &str, rep: &Value, list: &[Value]) -> Value {
    let s = rep["_meta"]["subject"].as_str().unwrap_or("");
    json!({
        "uuid": uuid_of(s),
        "url": url(base, "gespreksbijdragen", s),
        "gesprek": url(base, "gesprekken", rep["gesprek"].as_str().unwrap_or("")),
        "tekstGespreksBijdrage": rep["tekstGespreksBijdrage"],
        "verzender": verzender(base, list, rep["verzender"].as_str().unwrap_or("")),
        "leveringsmoment": rep["leveringsmoment"],
        "isReactieOp": rep["isReactieOp"].as_str().map(|r| json!(url(base, "gespreksbijdragen", r))).unwrap_or(Value::Null),
        "automatisch": rep["automatisch"].as_bool().unwrap_or(false),
        "bijlagen": rep.get("bijlagen").cloned().unwrap_or(json!([])),
    })
}

fn laatste(base: &str, b: &Value, list: &[Value]) -> Value {
    let tekst = b["tekstGespreksBijdrage"].as_str().unwrap_or("");
    let s = b["_meta"]["subject"].as_str().unwrap_or("");
    json!({
        "uuid": uuid_of(s),
        "url": url(base, "gespreksbijdragen", s),
        "verzender": verzender(base, list, b["verzender"].as_str().unwrap_or("")),
        "tekstFragment": tekst.chars().take(200).collect::<String>(),
        "leveringsmoment": b["leveringsmoment"],
        "aantalBijlagen": b["bijlagen"].as_array().map(|a| a.len()).unwrap_or(0),
    })
}

fn bad_request(detail: &str) -> Response {
    (
        StatusCode::BAD_REQUEST,
        [("content-type", "application/problem+json")],
        Json(json!({ "type": "about:blank", "title": "Bad request", "status": 400, "detail": detail })),
    )
        .into_response()
}

fn not_found() -> Response {
    (
        StatusCode::NOT_FOUND,
        [("content-type", "application/problem+json")],
        Json(json!({ "type": "about:blank", "title": "Not found", "status": 404, "detail": "Not found." })),
    )
        .into_response()
}

fn with_cursor(mut r: Response, cursor: &Value) -> Response {
    if let Some(v) = cursor.as_str().and_then(|c| HeaderValue::from_str(c).ok()) {
        r.headers_mut().insert("feed-cursor", v);
    }
    r
}

// ---------- reads ----------

#[derive(Deserialize, Default)]
struct ListParams {
    cursor: Option<String>,
    #[serde(rename = "pageSize")]
    page_size: Option<usize>,
    #[serde(rename = "aanleidingZaak")]
    aanleiding_zaak: Option<String>,
    #[serde(rename = "aanvangsmomentGesprek__gte")]
    vanaf: Option<String>,
    #[serde(rename = "aanvangsmomentGesprek__lte")]
    tot: Option<String>,
    #[serde(rename = "gespreksdeelname__partij")]
    partij: Option<String>,
    #[serde(rename = "gespreksdeelname__actor")]
    actor: Option<String>,
}

async fn list(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(p): Query<ListParams>,
) -> Response {
    let actor = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let base = base(&headers);
    let eq = |f: &str, v: &str| json!({ "op": "=", "args": [ { "property": f }, v ] });
    let mut conds = Vec::new();
    if let Some(z) = &p.aanleiding_zaak {
        conds.push(eq("aanleidingZaak", z));
    }
    if let Some(x) = &p.partij {
        conds.push(eq("gespreksdeelnames.partij", x));
    }
    if let Some(x) = &p.actor {
        conds.push(eq("gespreksdeelnames.actor", x));
    }
    if let Some(t) = &p.vanaf {
        conds.push(json!({ "op": ">=", "args": [ { "property": "aanvangsmomentGesprek" }, t ] }));
    }
    if let Some(t) = &p.tot {
        conds.push(json!({ "op": "<=", "args": [ { "property": "aanvangsmomentGesprek" }, t ] }));
    }
    let req = QueryRequest {
        type_name: GESPREK.into(),
        mine: false,
        about: None,
        filter: (!conds.is_empty()).then(|| json!({ "op": "and", "args": conds })),
        fields: None,
        page_size: Some(p.page_size.unwrap_or(20)),
        cursor: p.cursor.clone(),
        include: Some(vec![Include {
            reference: None,
            type_name: Some(BIJDRAGE.into()),
            via: Some("gesprek".into()),
            fields: None,
            limit: Some(1),
            name: Some("laatsteBijdrage".into()),
        }]),
        sort: Some(vec![SortKey {
            field: "aanvangsmomentGesprek".into(),
            order: Some("desc".into()),
        }]),
    };
    let v = match state.register.query(&actor, &req) {
        Ok(v) => v,
        Err(e) => return error_response(e),
    };
    let results: Vec<Value> = v["results"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|r| {
            r["_meta"]["subject"]
                .as_str()
                .is_some_and(|s| s.starts_with("urn:uuid:"))
        })
        .map(|r| {
            let list = deelnames(r["_meta"]["subject"].as_str().unwrap_or(""), r);
            let mut g = gesprek_json(&base, r);
            g["laatsteBijdrage"] = r["_included"]["laatsteBijdrage"]
                .get(0)
                .map(|b| laatste(&base, b, &list))
                .unwrap_or(Value::Null);
            g
        })
        .collect();
    let next = v["next"].as_str().map(|c| {
        let mut q = format!("cursor={}", crate::notificaties::urlencoding(c));
        for (k, val) in [
            ("pageSize", p.page_size.map(|n| n.to_string())),
            ("aanleidingZaak", p.aanleiding_zaak.clone()),
            ("aanvangsmomentGesprek__gte", p.vanaf.clone()),
            ("aanvangsmomentGesprek__lte", p.tot.clone()),
            ("gespreksdeelname__partij", p.partij.clone()),
            ("gespreksdeelname__actor", p.actor.clone()),
        ] {
            if let Some(val) = val {
                q.push_str(&format!("&{k}={}", crate::notificaties::urlencoding(&val)));
            }
        }
        format!("{base}/gesprekken?{q}")
    });
    with_cursor(
        Json(json!({ "next": next, "results": results })).into_response(),
        &v["feedCursor"],
    )
}

/// The gesprek as the actor sees it, with its deelnames and bijdragen (oldest first).
fn detail(
    state: &AppState,
    actor: &Actor,
    base: &str,
    uuid: &str,
) -> Result<(Value, Value), Response> {
    let s = subject(uuid);
    let rep = match state.register.get_subject(actor, &s) {
        Ok(r) if r["_meta"]["type"] == json!(GESPREK) => r,
        Ok(_) => return Err(not_found()),
        Err(e) => return Err(error_response(e)),
    };
    let bijdragen = state
        .register
        .query(
            actor,
            &QueryRequest {
                type_name: BIJDRAGE.into(),
                mine: false,
                about: None,
                filter: Some(json!({ "op": "=", "args": [ { "property": "gesprek" }, s ] })),
                fields: None,
                page_size: Some(500),
                cursor: None,
                include: None,
                sort: Some(vec![SortKey {
                    field: "leveringsmoment".into(),
                    order: None,
                }]),
            },
        )
        .map_err(error_response)?;
    let list = deelnames(&s, &rep);
    let mut g = gesprek_json(base, &rep);
    let aanvang = rep["aanvangsmomentGesprek"].clone();
    g["gespreksdeelnames"] = json!(list
        .iter()
        .map(|d| deelname_json(base, &s, &aanvang, d))
        .collect::<Vec<_>>());
    g["gespreksbijdragen"] = json!(bijdragen["results"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|b| bijdrage_json(base, b, &list))
        .collect::<Vec<_>>());
    Ok((g, bijdragen["feedCursor"].clone()))
}

async fn read(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(uuid): Path<String>,
) -> Response {
    let actor = match actor(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    match detail(&state, &actor, &base(&headers), &uuid) {
        Ok((g, cursor)) => with_cursor(Json(g).into_response(), &cursor),
        Err(r) => r,
    }
}

// ---------- writes ----------

async fn submit(
    state: &AppState,
    actor: &Actor,
    ty: &str,
    subj: &str,
    data: Value,
) -> Result<(), Response> {
    let event = json!({
        "specversion": "1.0",
        "id": uuid::Uuid::now_v7().to_string(),
        "source": SOURCE,
        "type": ty,
        "subject": subj,
        "data": data,
    });
    state
        .register
        .submit(actor, event)
        .await
        .map(|_| ())
        .map_err(error_response)
}

#[derive(Deserialize)]
struct DeelnameIn {
    #[serde(rename = "type")]
    kind: String,
    partij: Option<String>,
    actor: Option<String>,
    naam: String,
    namens: Option<String>,
}

impl DeelnameIn {
    fn to_state(&self) -> Result<Value, Response> {
        match (self.kind.as_str(), &self.partij, &self.actor) {
            ("partij", Some(_), _) | ("actor", _, Some(_)) => {}
            _ => {
                return Err(bad_request(
                    "A deelname of type partij needs `partij`, of type actor needs `actor`.",
                ))
            }
        }
        let mut d = json!({ "uuid": uuid::Uuid::now_v7().to_string(), "type": self.kind, "naam": self.naam });
        for (k, v) in [
            ("partij", &self.partij),
            ("actor", &self.actor),
            ("namens", &self.namens),
        ] {
            if let Some(v) = v {
                d[k] = json!(v);
            }
        }
        Ok(d)
    }
}

#[derive(Deserialize)]
struct VerzenderIn {
    gespreksdeelname: Option<String>,
    #[serde(rename = "nieuweDeelname")]
    nieuwe_deelname: Option<DeelnameIn>,
}

#[derive(Deserialize)]
struct EersteBijdrageIn {
    #[serde(rename = "tekstGespreksBijdrage")]
    tekst: String,
    #[serde(default)]
    bijlagen: Vec<Value>,
    verzender: VerzenderIn,
}

#[derive(Deserialize)]
struct GesprekIn {
    gespreksonderwerp: String,
    #[serde(rename = "aanleidingZaak")]
    aanleiding_zaak: Option<String>,
    #[serde(rename = "aanleidingThema")]
    aanleiding_thema: Option<String>,
    #[serde(rename = "aanleidingProductDienst")]
    aanleiding_product: Option<String>,
    #[serde(rename = "aanleidingAgendaAfspraak")]
    aanleiding_afspraak: Option<String>,
    #[serde(rename = "aanleidingPlan")]
    aanleiding_plan: Option<String>,
    ontvanger: Vec<DeelnameIn>,
    #[serde(rename = "eersteBijdrage")]
    eerste: EersteBijdrageIn,
    /// Not in the contract: the team at the gemeente; default the caller's own team.
    team: Option<String>,
}

async fn create(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Option<Json<GesprekIn>>,
) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let Some(Json(g)) = body else {
        return bad_request("Body must be a GesprekCreate.");
    };
    if g.ontvanger.is_empty() || g.eerste.tekst.trim().is_empty() {
        return bad_request("A gesprek needs at least one ontvanger and an eerste bijdrage.");
    }
    let mut list = Vec::new();
    for d in &g.ontvanger {
        match d.to_state() {
            Ok(v) => list.push(v),
            Err(r) => return r,
        }
    }
    // The verzender of the eerste bijdrage is a new deelname here (there are no others yet).
    match (
        &g.eerste.verzender.nieuwe_deelname,
        &g.eerste.verzender.gespreksdeelname,
    ) {
        (Some(d), _) => match d.to_state() {
            Ok(v) => list.push(v),
            Err(r) => return r,
        },
        _ => return bad_request("The eerste bijdrage needs verzender.nieuweDeelname."),
    }
    let team = g
        .team
        .clone()
        .or_else(|| actor.claims["team"].as_str().map(String::from));
    let uuid = uuid::Uuid::now_v7().to_string();
    let gesprek = subject(&uuid);
    let mut data = json!({
        "gespreksonderwerp": g.gespreksonderwerp,
        "gespreksdeelnames": list,
    });
    for (k, v) in [
        ("aanleidingZaak", &g.aanleiding_zaak),
        ("aanleidingThema", &g.aanleiding_thema),
        ("aanleidingProductDienst", &g.aanleiding_product),
        ("aanleidingAgendaAfspraak", &g.aanleiding_afspraak),
        ("aanleidingPlan", &g.aanleiding_plan),
        ("team", &team),
    ] {
        if let Some(v) = v {
            data[k] = json!(v);
        }
    }
    let commits = json!({ "commits": [
        { "resourceId": gesprek, "type": GESPREK, "resourceData": data },
        { "resourceId": subject(&uuid::Uuid::now_v7().to_string()), "type": BIJDRAGE,
          "resourceData": { "gesprek": gesprek, "tekstGespreksBijdrage": g.eerste.tekst, "bijlagen": g.eerste.bijlagen } },
    ] });
    if let Err(r) = submit(
        &state,
        &actor,
        "nl.vng.gesprekken.gesprek.gestart",
        &gesprek,
        commits,
    )
    .await
    {
        return r;
    }
    let base = base(&headers);
    match detail(&state, &actor, &base, &uuid) {
        Ok((mut g, _)) => {
            g.as_object_mut().map(|o| o.remove("gespreksbijdragen"));
            g.as_object_mut().map(|o| o.remove("gespreksdeelnames"));
            (StatusCode::CREATED, Json(g)).into_response()
        }
        Err(r) => r,
    }
}

#[derive(Deserialize)]
struct BijdrageIn {
    gesprek: String,
    #[serde(rename = "tekstGespreksBijdrage")]
    tekst: String,
    #[serde(rename = "isReactieOp")]
    is_reactie_op: Option<String>,
    #[serde(default)]
    bijlagen: Vec<Value>,
    verzender: VerzenderIn,
}

async fn bijdrage(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Option<Json<BijdrageIn>>,
) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let Some(Json(b)) = body else {
        return bad_request("Body must be a GespreksbijdrageCreate.");
    };
    let base = base(&headers);
    let gesprek = subject(uuid_of(&b.gesprek));
    let rep = match state.register.get_subject(&actor, &gesprek) {
        Ok(r) => r,
        Err(e) => return error_response(e),
    };
    let list = deelnames(&gesprek, &rep);
    // The verzender is who writes (the token). A named deelname must be the caller's.
    if let Some(d) = &b.verzender.gespreksdeelname {
        let own = deelname_of(&list, &actor.id).and_then(|x| x["uuid"].as_str());
        if own != Some(uuid_of(d)) {
            return bad_request(
                "verzender.gespreksdeelname is not the caller's deelname in this gesprek.",
            );
        }
    }
    if b.verzender.nieuwe_deelname.is_some() {
        return bad_request("nieuweDeelname: add the deelname first with POST /gespreksdeelnames.");
    }
    let uuid = uuid::Uuid::now_v7().to_string();
    let mut data =
        json!({ "gesprek": gesprek, "tekstGespreksBijdrage": b.tekst, "bijlagen": b.bijlagen });
    if let Some(r) = &b.is_reactie_op {
        data["isReactieOp"] = json!(subject(uuid_of(r)));
    }
    if let Err(r) = submit(
        &state,
        &actor,
        "nl.vng.gesprekken.bijdrage.toegevoegd",
        &subject(&uuid),
        json!({ "type": BIJDRAGE, "resourceData": data }),
    )
    .await
    {
        return r;
    }
    match state.register.get_subject(&actor, &subject(&uuid)) {
        Ok(rep) => (StatusCode::CREATED, Json(bijdrage_json(&base, &rep, &list))).into_response(),
        Err(e) => error_response(e),
    }
}

async fn eindigen(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(uuid): Path<String>,
) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let s = subject(&uuid);
    if let Err(r) = submit(
        &state,
        &actor,
        "nl.vng.gesprekken.gesprek.afgesloten",
        &s,
        json!({ "patch": {} }),
    )
    .await
    {
        return r;
    }
    match state.register.get_subject(&actor, &s) {
        Ok(rep) => Json(gesprek_json(&base(&headers), &rep)).into_response(),
        Err(e) => error_response(e),
    }
}

#[derive(Deserialize)]
struct DeelnameCreateIn {
    gesprek: String,
    #[serde(flatten)]
    deelname: DeelnameIn,
}

async fn deelname(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Option<Json<DeelnameCreateIn>>,
) -> Response {
    let actor = match writer(&state, &headers).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let Some(Json(b)) = body else {
        return bad_request("Body must be a GespreksdeelnameCreate.");
    };
    let gesprek = subject(uuid_of(&b.gesprek));
    let rep = match state.register.get_subject(&actor, &gesprek) {
        Ok(r) => r,
        Err(e) => return error_response(e),
    };
    let new = match b.deelname.to_state() {
        Ok(v) => v,
        Err(r) => return r,
    };
    // A list field is replaced whole; keep the derived uuids of older deelnames.
    let mut list = deelnames(&gesprek, &rep);
    list.push(new.clone());
    let previous = rep["_meta"]["head"].clone();
    let data = json!({ "patch": { "gespreksdeelnames": list }, "previousCommit": previous });
    if let Err(r) = submit(
        &state,
        &actor,
        "nl.vng.gesprekken.deelname.toegevoegd",
        &gesprek,
        data,
    )
    .await
    {
        return r;
    }
    let aanvang = rep["aanvangsmomentGesprek"].clone();
    (
        StatusCode::CREATED,
        Json(deelname_json(&base(&headers), &gesprek, &aanvang, &new)),
    )
        .into_response()
}
