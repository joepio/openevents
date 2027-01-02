//! Errors and feedback to Sentry (docs/beheer.md). Off without `OPENEVENTS_SENTRY_DSN`.
//!
//! OpenEvents holds case files, so nothing goes out that could carry one: no message of an
//! error or a panic, no url, no token, no user, no ip address. What does go out is a place
//! in our own code, a route pattern and values from the fixed lists below. Browsers only
//! talk to this server, never to Sentry. The one free text is what someone types as feedback.

use std::collections::HashSet;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use axum::extract::{DefaultBodyLimit, MatchedPath, Request, State};
use axum::http::{HeaderMap, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::{mpsc, oneshot};

use crate::{actor, problem, AppState};

const SCHERMEN: &[&str] = &[
    "werkplek/zaken",
    "werkplek/zaak",
    "werkplek/nieuw",
    "werkplek/overzicht",
    "werkplek/bewaren",
    "werkplek/sjablonen",
    "werkplek/diensten",
    "mijnoverheid/home",
    "mijnoverheid/lijst",
    "mijnoverheid/detail",
    "formulieren/overzicht",
    "formulieren/invullen",
    "ui",
];
const BROWSERS: &[&str] = &["Chrome", "Edge", "Firefox", "Safari", "anders"];
const SYSTEMEN: &[&str] = &["Windows", "macOS", "Linux", "Android", "iOS", "anders"];
const SOORTEN: &[&str] = &["TypeError", "ReferenceError", "RangeError", "SyntaxError"];
const BESTANDEN: &[&str] = &[
    "/werkplek",
    "/werkplek/app.js",
    "/werkplek/kaart.js",
    "/mijnoverheid",
    "/formulieren",
    "/ui",
    "/feedback.js",
];
const MAX_TEKST: usize = 2000;
/// Per window: a public demo must not be a way to fill someone's Sentry.
const VENSTER: Duration = Duration::from_secs(600);
const MAX_FOUTEN: usize = 30;
const MAX_FEEDBACK: usize = 30;

#[derive(Clone, Debug, PartialEq)]
pub struct Config {
    url: String,
    key: String,
    pub omgeving: String,
    pub release: String,
}

impl Config {
    /// `https://<key>@<host>/<project>`, as Sentry shows it.
    pub fn new(dsn: &str, omgeving: &str, release: &str) -> Result<Self, String> {
        let u = url::Url::parse(dsn).map_err(|e| format!("OPENEVENTS_SENTRY_DSN: {e}"))?;
        let (pad, project) = u.path().rsplit_once('/').unwrap_or_default();
        let host = u.host_str().unwrap_or_default();
        if u.username().is_empty() || host.is_empty() || project.is_empty() {
            return Err("OPENEVENTS_SENTRY_DSN: verwacht https://sleutel@host/project".into());
        }
        let poort = u.port().map(|p| format!(":{p}")).unwrap_or_default();
        Ok(Self {
            url: format!(
                "{}://{host}{poort}{pad}/api/{project}/envelope/",
                u.scheme()
            ),
            key: u.username().into(),
            omgeving: omgeving.into(),
            release: release.into(),
        })
    }

    pub fn from_env() -> Option<Result<Self, String>> {
        let var = |k: &str| std::env::var(k).ok().filter(|v| !v.is_empty());
        let dsn = var("OPENEVENTS_SENTRY_DSN")?;
        let release = var("OPENEVENTS_RELEASE").unwrap_or(env!("CARGO_PKG_VERSION").into());
        Some(Self::new(
            &dsn,
            &var("OPENEVENTS_OMGEVING").unwrap_or("productie".into()),
            &release,
        ))
    }
}

struct Bericht {
    event: Value,
    klaar: Option<oneshot::Sender<bool>>,
}

/// What was let through in the current window.
#[derive(Default)]
struct Teller {
    sinds: Option<Instant>,
    fouten: HashSet<String>,
    feedback: usize,
}

struct Kanaal {
    config: Config,
    tx: mpsc::Sender<Bericht>,
    teller: Mutex<Teller>,
}

static KANAAL: OnceLock<Kanaal> = OnceLock::new();

/// Starts sending, once per process. Needs a tokio runtime.
pub fn start(config: Config) {
    let (tx, mut rx) = mpsc::channel::<Bericht>(100);
    let c = config.clone();
    let kanaal = Kanaal {
        config,
        tx,
        teller: Mutex::default(),
    };
    if KANAAL.set(kanaal).is_err() {
        return;
    }
    tokio::spawn(async move {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .build()
            .expect("http client");
        while let Some(b) = rx.recv().await {
            let ok = stuur(&http, &c, &b).await;
            if let Some(klaar) = b.klaar {
                let _ = klaar.send(ok);
            }
        }
    });
    let eerder = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        // Only the place: the message can hold a value from a case.
        if let Some(l) = info.location() {
            fout_op_plek("panic", l.file(), l.line());
        }
        eerder(info);
    }));
}

async fn stuur(http: &reqwest::Client, c: &Config, b: &Bericht) -> bool {
    let body = format!(
        "{}\n{}\n{}\n",
        json!({ "event_id": b.event["event_id"], "sent_at": chrono::Utc::now().to_rfc3339() }),
        json!({ "type": "event" }),
        b.event
    );
    let r = http
        .post(&c.url)
        .header("content-type", "application/x-sentry-envelope")
        .header(
            "x-sentry-auth",
            format!(
                "Sentry sentry_version=7, sentry_client=openevents/{}, sentry_key={}",
                env!("CARGO_PKG_VERSION"),
                c.key
            ),
        )
        .body(body)
        .send()
        .await;
    match r {
        Ok(r) if r.status().is_success() => true,
        // warn, not error: an error would be reported again.
        Ok(r) => {
            tracing::warn!("Sentry antwoordt {}", r.status());
            false
        }
        Err(e) => {
            tracing::warn!("Sentry niet bereikbaar: {}", e.without_url());
            false
        }
    }
}

impl Kanaal {
    fn teller(&self) -> std::sync::MutexGuard<'_, Teller> {
        let mut t = self.teller.lock().unwrap_or_else(|e| e.into_inner());
        if t.sinds.is_none_or(|s| s.elapsed() > VENSTER) {
            *t = Teller {
                sinds: Some(Instant::now()),
                ..Default::default()
            };
        }
        t
    }

    fn event(&self, platform: &str, mut extra: Value) -> Value {
        extra["event_id"] = json!(uuid::Uuid::new_v4().simple().to_string());
        extra["timestamp"] = json!(chrono::Utc::now().to_rfc3339());
        extra["platform"] = json!(platform);
        extra["environment"] = json!(self.config.omgeving);
        extra["release"] = json!(self.config.release);
        // Without this Sentry adds the address the event came from: that of this server. GlitchTip
        // does not read it: there the proxy in front has to leave the address out (docs/beheer.md).
        extra["sdk"] = json!({ "name": "openevents", "version": env!("CARGO_PKG_VERSION"), "settings": { "infer_ip": "never" } });
        extra
    }

    /// The same error counts once per window. Returns the reference, if it was sent.
    fn fout(&self, sleutel: String, platform: &str, extra: Value) -> Option<String> {
        {
            let mut t = self.teller();
            if t.fouten.len() >= MAX_FOUTEN || !t.fouten.insert(sleutel) {
                return None;
            }
        }
        let event = self.event(platform, extra);
        let id = event["event_id"].as_str().map(String::from);
        let b = Bericht { event, klaar: None };
        self.tx.try_send(b).ok().and(id)
    }
}

/// An error at a place in the server's own code, without its message.
fn fout_op_plek(soort: &str, bestand: &str, regel: u32) {
    let Some(k) = KANAAL.get() else { return };
    // Without the home directory of whoever built this.
    let bestand = bestand
        .rfind("crates/")
        .or_else(|| bestand.rfind("registry/src/"))
        .map_or(bestand, |i| &bestand[i..]);
    k.fout(
        format!("{soort} {bestand}:{regel}"),
        "rust",
        json!({
            "level": if soort == "panic" { "fatal" } else { "error" },
            "logger": "server",
            "exception": { "values": [{ "type": soort, "value": format!("{bestand}:{regel}"),
                "stacktrace": { "frames": [{ "filename": bestand, "lineno": regel, "in_app": bestand.starts_with("crates/") }] } }] },
        }),
    );
}

/// Every `tracing::error!` in OpenEvents, as a place in the code. The text stays in the log.
pub struct Logfouten;

impl<S: tracing::Subscriber> tracing_subscriber::Layer<S> for Logfouten {
    fn on_event(&self, e: &tracing::Event<'_>, _: tracing_subscriber::layer::Context<'_, S>) {
        let m = e.metadata();
        if *m.level() == tracing::Level::ERROR && m.target().starts_with("openevents") {
            fout_op_plek("log", m.file().unwrap_or(m.target()), m.line().unwrap_or(0));
        }
    }
}

/// Reports an answer in the 500 range with the route pattern, never the url itself.
pub async fn bewaak(req: Request, next: Next) -> Response {
    let methode = req.method().clone();
    let route = req.extensions().get::<MatchedPath>().cloned();
    let res = next.run(req).await;
    if let (true, Some(k), Some(route)) = (res.status().is_server_error(), KANAAL.get(), route) {
        let (status, route) = (res.status().as_u16(), route.as_str());
        let wat = format!("{methode} {route}: {status}");
        k.fout(
            wat.clone(),
            "rust",
            json!({ "level": "error", "logger": "http", "message": { "formatted": wat }, "fingerprint": [wat],
                "tags": { "route": route, "status": status.to_string() } }),
        );
    }
    res
}

/// For `/ui/config`: null hides the feedback button.
pub fn ui_config() -> Value {
    KANAAL.get().map_or(
        Value::Null,
        |k| json!({ "versie": k.config.release, "omgeving": k.config.omgeving }),
    )
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/feedback", post(feedback))
        .route("/fouten", post(browserfout))
        .layer(DefaultBodyLimit::max(16 * 1024))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Omgeving {
    scherm: String,
    browser: String,
    systeem: String,
}

impl Omgeving {
    fn tags(&self) -> Option<Value> {
        (SCHERMEN.contains(&self.scherm.as_str())
            && BROWSERS.contains(&self.browser.as_str())
            && SYSTEMEN.contains(&self.systeem.as_str()))
        .then(|| json!({ "scherm": self.scherm, "browser.name": self.browser, "os.name": self.systeem }))
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Feedback {
    tekst: String,
    #[serde(default)]
    email: String,
    context: Omgeving,
    foutreferentie: Option<String>,
}

fn ongeldig(detail: &str) -> Response {
    problem(
        StatusCode::UNPROCESSABLE_ENTITY,
        "Niet verstuurd",
        detail,
        None,
    )
}

fn uit() -> Response {
    problem(StatusCode::NOT_FOUND, "Not found", "Not found.", None)
}

async fn feedback(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Result<Json<Feedback>, axum::extract::rejection::JsonRejection>,
) -> Response {
    let Some(k) = KANAAL.get() else { return uit() };
    // A read-only persona may give feedback too: it changes nothing here.
    if let Err(r) = actor(&state, &headers).await {
        return r;
    }
    let Ok(Json(f)) = body else {
        return ongeldig("Onbekende velden of geen geldige JSON.");
    };
    let (tekst, email) = (f.tekst.trim(), f.email.trim());
    let Some(mut tags) = f.context.tags() else {
        return ongeldig("Onbekend scherm, browser of systeem.");
    };
    tags["soort"] = json!("feedback");
    if tekst.is_empty() || tekst.chars().count() > MAX_TEKST {
        return ongeldig("Schrijf een bericht van hooguit 2000 tekens.");
    }
    if !email.is_empty() && (email.len() > 200 || !email.contains('@') || email.contains(' ')) {
        return ongeldig("Dit is geen e-mailadres.");
    }
    if bevat_bsn(tekst) || bevat_bsn(email) {
        return ongeldig("Er lijkt een BSN in te staan. Haal dat weg en verstuur opnieuw.");
    }
    let fout = match f.foutreferentie.as_deref().map(uuid::Uuid::parse_str) {
        Some(Err(_)) => return ongeldig("Onbekende foutreferentie."),
        Some(Ok(id)) => Some(id.simple().to_string()),
        None => None,
    };
    {
        let mut t = k.teller();
        if t.feedback >= MAX_FEEDBACK {
            return problem(
                StatusCode::TOO_MANY_REQUESTS,
                "Niet verstuurd",
                "Er komt nu veel feedback binnen. Probeer het over tien minuten opnieuw.",
                None,
            );
        }
        t.feedback += 1;
    }
    let mut inhoud = json!({ "message": tekst, "source": "openevents" });
    if !email.is_empty() {
        inhoud["contact_email"] = json!(email);
    }
    if let Some(id) = fout {
        inhoud["associated_event_id"] = json!(id);
    }
    // An ordinary event, not Sentry's feedback item: GlitchTip only shows feedback that hangs
    // on an error, and drops the tags. Its own fingerprint: every message is its own issue.
    // The title holds no text of the user: it ends up in notification mails.
    let titel = format!("Feedback ({})", f.context.scherm);
    let mut event = k.event(
        "other",
        json!({ "level": "info", "logger": "feedback", "message": { "formatted": titel },
            "tags": tags, "contexts": { "feedback": inhoud } }),
    );
    event["fingerprint"] = json!(["feedback", event["event_id"]]);
    let (klaar, antwoord) = oneshot::channel();
    let b = Bericht {
        event,
        klaar: Some(klaar),
    };
    // Say it arrived only when it did.
    if k.tx.try_send(b).is_ok() && antwoord.await.unwrap_or(false) {
        return StatusCode::NO_CONTENT.into_response();
    }
    problem(
        StatusCode::BAD_GATEWAY,
        "Niet verstuurd",
        "De feedback kwam niet aan. Probeer het later opnieuw.",
        None,
    )
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Browserfout {
    soort: String,
    context: Omgeving,
    stapel: Vec<Regel>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Regel {
    functie: String,
    bestand: String,
    regel: u32,
    kolom: u32,
}

async fn browserfout(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Result<Json<Browserfout>, axum::extract::rejection::JsonRejection>,
) -> Response {
    let Some(k) = KANAAL.get() else { return uit() };
    if let Err(r) = actor(&state, &headers).await {
        return r;
    }
    let Ok(Json(f)) = body else {
        return ongeldig("Onbekende velden of geen geldige JSON.");
    };
    let (Some(tags), true) = (f.context.tags(), SOORTEN.contains(&f.soort.as_str())) else {
        return ongeldig("Onbekende soort of context.");
    };
    // Frames outside our own pages (an extension, a pasted script) say nothing about us.
    let stapel: Vec<&Regel> = f
        .stapel
        .iter()
        .filter(|r| BESTANDEN.contains(&r.bestand.as_str()))
        .take(30)
        .collect();
    let Some(plek) = stapel
        .first()
        .map(|r| format!("{}:{}:{}", r.bestand, r.regel, r.kolom))
    else {
        return ongeldig("Geen plek in OpenEvents.");
    };
    // Sentry wants the oldest call first.
    let frames: Vec<Value> = stapel
        .iter()
        .rev()
        .map(|r| {
            let naam = r.functie.len() <= 60
                && r.functie
                    .chars()
                    .all(|c| c.is_ascii_alphabetic() || "_$.<>".contains(c));
            json!({ "function": if naam { r.functie.as_str() } else { "?" }, "filename": r.bestand,
                "lineno": r.regel, "colno": r.kolom, "in_app": true })
        })
        .collect();
    let id = k.fout(
        format!("{} {plek}", f.soort),
        "javascript",
        json!({ "level": "error", "logger": "browser", "tags": tags,
            "exception": { "values": [{ "type": f.soort, "value": plek, "stacktrace": { "frames": frames } }] } }),
    );
    (StatusCode::ACCEPTED, Json(json!({ "foutreferentie": id }))).into_response()
}

/// Nine digits that pass the elfproef, also when written with dots, dashes or spaces.
fn bevat_bsn(tekst: &str) -> bool {
    // Runs of digits that a single separator holds together, then every way to join them.
    let mut groep: Vec<String> = vec![String::new()];
    let raak =
        |g: &[String]| (0..g.len()).any(|i| (i..g.len()).any(|j| elfproef(&g[i..=j].concat())));
    for c in tekst.chars() {
        let laatste_leeg = groep.last().is_none_or(String::is_empty);
        if c.is_ascii_digit() {
            groep.last_mut().expect("never empty").push(c);
        } else if !laatste_leeg && groep.len() < 9 && matches!(c, '.' | '-' | ' ' | '\u{a0}') {
            groep.push(String::new());
        } else {
            if raak(&groep) {
                return true;
            }
            groep = vec![String::new()];
        }
    }
    raak(&groep)
}

fn elfproef(s: &str) -> bool {
    let d: Vec<i64> = s.bytes().map(|b| i64::from(b - b'0')).collect();
    d.len() == 9
        && d.iter().any(|x| *x != 0)
        && (d[..8]
            .iter()
            .zip((2..=9).rev())
            .map(|(x, w)| x * w)
            .sum::<i64>()
            - d[8])
            % 11
            == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dsn_becomes_the_envelope_url() {
        let c = Config::new("https://abc@o1.ingest.de.sentry.io/42", "test", "1").unwrap();
        assert_eq!(c.url, "https://o1.ingest.de.sentry.io/api/42/envelope/");
        assert_eq!(c.key, "abc");
        let c = Config::new("http://abc@localhost:9000/sentry/42", "test", "1").unwrap();
        assert_eq!(c.url, "http://localhost:9000/sentry/api/42/envelope/");
        for fout in ["", "https://o1.sentry.io/42", "https://abc@o1.sentry.io/"] {
            assert!(Config::new(fout, "test", "1").is_err(), "{fout}");
        }
    }

    #[test]
    fn a_bsn_is_found_however_it_is_written() {
        for t in [
            "111222333",
            "bsn 111.222.333!",
            "Jan (1112 22 333)",
            "in 2026 111222333",
        ] {
            assert!(bevat_bsn(t), "{t}");
        }
        for t in [
            "",
            "06 12345678",
            "111222334",
            "000000000",
            "zaak 2026-000123",
            "111222333444",
        ] {
            assert!(!bevat_bsn(t), "{t}");
        }
    }
}
