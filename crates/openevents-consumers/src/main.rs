//! Consumers for OpenEvents. They follow the stream as a system actor, with their own
//! cursor, and react by writing events or sending mail. Reactions stay out of the
//! register (docs/architectuur.md); later they can move into modules (ADR-0007).
//!
//! Two consumers, each on when configured:
//!
//! - **klantcontact**: when a gesprek is closed (`nl.vng.gesprekken.gesprek.afgesloten`),
//!   register a klantcontact for the inwoner (`nl.vng.klantcontacten.klantcontact.geregistreerd`),
//!   with the zaak and the gesprek. The event id is derived from the closing event, so
//!   running twice stores it once.
//! - **mail**: for event types in a rules file, look up the inwoner (a field path in the
//!   resource), find an e-mail address (`nl.vng.klantcontacten.digitaaladres`) and send a
//!   short notice without content (Wmebv: "er is iets veranderd, kijk in uw omgeving").
//!
//! Configuration (environment):
//! - `OPENEVENTS_URL` (default `http://localhost:8080`)
//! - `OPENEVENTS_TOKEN`: the Authorization value, such as `Bearer dev:urn:openevents:consumers|rol=systeem`
//! - `CONSUMERS`: comma separated, `klantcontact`, `mail` (default both)
//! - `CONSUMERS_STATE`: file for the cursor (default `consumers.cursor`); without a file,
//!   start at the current head
//! - `MAIL_RULES`: JSON file with rules (see `examples/consumers/mail.json`)
//! - `SMTP_HOST`, `SMTP_PORT` (default 1025, plain, as Mailpit), `MAIL_FROM`, `PORTAL_URL`

use std::time::Duration;

use lettre::message::header::ContentType;
use lettre::{AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor};
use serde::Deserialize;
use serde_json::{json, Value};
use tracing::{info, warn};

const GESPREK_GESLOTEN: &str = "nl.vng.gesprekken.gesprek.afgesloten";
const KLANTCONTACT: &str = "nl.vng.klantcontacten.klantcontact.geregistreerd";
const DIGITAAL_ADRES: &str = "nl.vng.klantcontacten.digitaaladres";

#[derive(Deserialize, Clone)]
struct MailRule {
    /// Event type, or a prefix ending in `.`
    #[serde(rename = "type")]
    type_prefix: String,
    /// Path in the resource to the inwoner (`aanvrager.partij`, `voor.partij`).
    partij: String,
    /// Subject line; `{veld}` takes a field of the resource.
    onderwerp: String,
    /// Body; same placeholders, plus `{link}`.
    tekst: String,
}

struct Client {
    http: reqwest::Client,
    base: String,
    token: String,
}

impl Client {
    async fn get(&self, path: &str) -> Result<Value, String> {
        let r = self
            .http
            .get(format!("{}{path}", self.base))
            .header("Authorization", &self.token)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !r.status().is_success() {
            return Err(format!("GET {path}: {}", r.status()));
        }
        r.json().await.map_err(|e| e.to_string())
    }

    async fn post(&self, path: &str, body: &Value) -> Result<Value, String> {
        let r = self
            .http
            .post(format!("{}{path}", self.base))
            .header("Authorization", &self.token)
            .json(body)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        let status = r.status();
        let v: Value = r.json().await.unwrap_or(Value::Null);
        if !status.is_success() {
            return Err(format!("POST {path}: {status} {v}"));
        }
        Ok(v)
    }

    async fn state(&self, subject: &str) -> Result<Value, String> {
        let v = self.get(&format!("/subjects/{}", enc(subject))).await?;
        Ok(v.get("state").cloned().unwrap_or(v))
    }
}

fn enc(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn lookup<'a>(v: &'a Value, path: &str) -> Option<&'a Value> {
    path.split('.').try_fold(v, |v, p| v.get(p))
}

fn fill(template: &str, state: &Value, link: &str) -> String {
    let mut out = template.replace("{link}", link);
    while let Some(i) = out.find('{') {
        let Some(j) = out[i..].find('}') else { break };
        let key = out[i + 1..i + j].to_string();
        let val = lookup(state, &key)
            .map(|v| {
                v.as_str()
                    .map(String::from)
                    .unwrap_or_else(|| v.to_string())
            })
            .unwrap_or_default();
        out.replace_range(i..i + j + 1, &val);
    }
    out
}

/// Klantcontact when a gesprek closes.
async fn klantcontact(c: &Client, event: &Value) -> Result<(), String> {
    let gesprek = event["subject"].as_str().unwrap_or_default();
    let state = c.state(gesprek).await?;
    let Some(partij) = state["gespreksdeelnames"]
        .as_array()
        .and_then(|l| l.iter().find_map(|d| d["partij"].as_str()))
    else {
        info!(gesprek, "gesprek zonder inwoner: geen klantcontact");
        return Ok(());
    };
    let subject = format!(
        "urn:uuid:{}",
        uuid::Uuid::new_v5(
            &uuid::Uuid::NAMESPACE_URL,
            format!("klantcontact:{gesprek}").as_bytes()
        )
    );
    let mut data = json!({
        "kanaal": "gesprek",
        "onderwerp": state["gespreksonderwerp"].as_str().unwrap_or("Gesprek"),
        "inhoud": format!("Gesprek gesloten: {}", state["afsluitreden"].as_str().unwrap_or("zonder reden")),
        "partij": partij,
        "gesprek": gesprek,
        "plaatsgevondenOp": event["time"],
    });
    if let Some(z) = state["aanleidingZaak"].as_str() {
        data["zaak"] = json!(z);
    }
    let ev = json!({
        "specversion": "1.0",
        "id": format!("klantcontact-{}", event["id"].as_str().unwrap_or_default()),
        "source": "urn:openevents:consumers",
        "type": KLANTCONTACT,
        "subject": subject,
        "data": { "type": "nl.vng.klantcontacten.klantcontact", "resourceData": data },
    });
    c.post("/events", &ev).await?;
    info!(gesprek, subject, "klantcontact geregistreerd");
    Ok(())
}

struct Mailer {
    rules: Vec<MailRule>,
    smtp: AsyncSmtpTransport<Tokio1Executor>,
    from: String,
    portal: String,
}

async fn mail(c: &Client, m: &Mailer, event: &Value) -> Result<(), String> {
    let typ = event["type"].as_str().unwrap_or_default();
    let Some(rule) = m.rules.iter().find(|r| {
        typ == r.type_prefix || (r.type_prefix.ends_with('.') && typ.starts_with(&r.type_prefix))
    }) else {
        return Ok(());
    };
    let subject = event["subject"].as_str().unwrap_or_default();
    let state = c.state(subject).await?;
    let Some(partij) = lookup(&state, &rule.partij).and_then(|v| v.as_str()) else {
        return Ok(());
    };
    // A melder without an account left an e-mailadres: the bericht goes there directly.
    if let Some(adres) = partij.strip_prefix("mailto:") {
        return verstuur(m, adres, &rule.onderwerp, &rule.tekst, &state, typ).await;
    }
    let q = json!({
        "type": DIGITAAL_ADRES,
        "filter": { "op": "and", "args": [
            { "op": "=", "args": [ { "property": "partij" }, partij ] },
            { "op": "=", "args": [ { "property": "soort" }, "email" ] } ] },
    });
    let res = c.post("/query", &q).await?;
    let Some(adres) = res["results"]
        .as_array()
        .and_then(|l| l.iter().find_map(|a| a["adres"].as_str()))
    else {
        info!(partij, "geen e-mailadres: geen mail");
        return Ok(());
    };
    verstuur(m, adres, &rule.onderwerp, &rule.tekst, &state, typ).await
}

async fn verstuur(
    m: &Mailer,
    adres: &str,
    onderwerp: &str,
    tekst: &str,
    state: &Value,
    typ: &str,
) -> Result<(), String> {
    let msg = Message::builder()
        .from(m.from.parse().map_err(|e| format!("MAIL_FROM: {e}"))?)
        .to(adres.parse().map_err(|e| format!("adres {adres}: {e}"))?)
        .subject(fill(onderwerp, state, &m.portal))
        .header(ContentType::TEXT_PLAIN)
        .body(fill(tekst, state, &m.portal))
        .map_err(|e| e.to_string())?;
    m.smtp.send(msg).await.map_err(|e| e.to_string())?;
    info!(typ, adres, "mail verstuurd");
    Ok(())
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();
    let env = |k: &str, d: &str| std::env::var(k).unwrap_or_else(|_| d.to_string());
    let c = Client {
        http: reqwest::Client::new(),
        base: env("OPENEVENTS_URL", "http://localhost:8080")
            .trim_end_matches('/')
            .to_string(),
        token: env(
            "OPENEVENTS_TOKEN",
            "Bearer dev:urn:openevents:consumers|rol=systeem",
        ),
    };
    let wanted = env("CONSUMERS", "klantcontact,mail");
    let do_kc = wanted.split(',').any(|s| s.trim() == "klantcontact");
    let mailer = if wanted.split(',').any(|s| s.trim() == "mail") {
        let rules: Vec<MailRule> =
            match std::fs::read(env("MAIL_RULES", "examples/consumers/mail.json")) {
                Ok(b) => serde_json::from_slice(&b).expect("MAIL_RULES: geen geldige regels"),
                Err(e) => {
                    warn!("mail uit: MAIL_RULES niet te lezen ({e})");
                    vec![]
                }
            };
        let port: u16 = env("SMTP_PORT", "1025").parse().unwrap_or(1025);
        Some(Mailer {
            rules,
            smtp: AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(env(
                "SMTP_HOST",
                "localhost",
            ))
            .port(port)
            .build(),
            from: env("MAIL_FROM", "Gemeente Demodam <noreply@demodam.nl>"),
            portal: env("PORTAL_URL", "http://localhost:8080/mijnoverheid"),
        })
    } else {
        None
    };

    let state_file = env("CONSUMERS_STATE", "consumers.cursor");
    let mut cursor: String = match std::fs::read_to_string(&state_file) {
        Ok(s) => s.trim().to_string(),
        Err(_) => loop {
            match c
                .get("/events?format=json&limit=1&after=999999999999")
                .await
            {
                Ok(v) => break v["head"].as_str().unwrap_or("0").to_string(),
                Err(e) => {
                    warn!("OpenEvents niet bereikbaar: {e}");
                    tokio::time::sleep(Duration::from_secs(3)).await;
                }
            }
        },
    };
    info!(
        cursor,
        klantcontact = do_kc,
        mail = mailer.is_some(),
        "consumers gestart"
    );
    loop {
        let page = match c
            .get(&format!("/events?format=json&limit=100&after={cursor}"))
            .await
        {
            Ok(p) => p,
            Err(e) => {
                warn!("{e}");
                tokio::time::sleep(Duration::from_secs(3)).await;
                continue;
            }
        };
        let events = page["events"].as_array().cloned().unwrap_or_default();
        for e in &events {
            let typ = e["type"].as_str().unwrap_or_default();
            // At least once: a failure is retried from this event on the next round.
            let r = async {
                if do_kc && typ == GESPREK_GESLOTEN {
                    klantcontact(&c, e).await?;
                }
                if let Some(m) = &mailer {
                    mail(&c, m, e).await?;
                }
                Ok::<(), String>(())
            }
            .await;
            if let Err(err) = r {
                warn!(typ, "{err}; opnieuw over 5 s");
                tokio::time::sleep(Duration::from_secs(5)).await;
                break;
            }
            if let Some(s) = e["sequence"].as_str() {
                cursor = s.to_string();
                let _ = std::fs::write(&state_file, &cursor);
            }
        }
        if events.is_empty() || !page["hasMore"].as_bool().unwrap_or(false) {
            tokio::time::sleep(Duration::from_millis(500)).await;
        }
    }
}
