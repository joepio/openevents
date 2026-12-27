//! The start page on `/` and the strip on top of every screen, so that a visitor of a demo
//! sees which screens there are, for whom, and can switch between them.

use axum::http::{header, HeaderValue};
use axum::response::{IntoResponse, Response};

use crate::AppState;

struct Scherm {
    pad: &'static str,
    voor: &'static str,
    naam: &'static str,
    uitleg: &'static str,
    /// Shows nothing but an error without the domain modules (docs/modules.md).
    modules: bool,
}

const SCHERMEN: &[Scherm] = &[
    Scherm {
        pad: "/mijnoverheid",
        voor: "Inwoner",
        naam: "Mijn Demodam",
        uitleg: "Je eigen zaken, taken, berichten en gesprekken met de gemeente.",
        modules: false,
    },
    Scherm {
        pad: "/formulieren",
        voor: "Inwoner",
        naam: "Formulieren",
        uitleg: "Iets aanvragen of melden, en verdergaan met een concept.",
        modules: true,
    },
    Scherm {
        pad: "/werkplek",
        voor: "Medewerker",
        naam: "Werkplek",
        uitleg: "Zaken en taken behandelen, brieven maken en reageren op inwoners.",
        modules: true,
    },
    Scherm {
        pad: "/ui",
        voor: "Ontwikkelaar",
        naam: "Techniek",
        uitleg: "De ruwe events, queries en profielen onder de andere schermen.",
        modules: false,
    },
];

/// The screens that work here: a visitor is not sent to an error.
fn schermen(state: &AppState) -> impl Iterator<Item = &'static Scherm> {
    let modules = state.modules.is_some();
    SCHERMEN.iter().filter(move |s| modules || !s.modules)
}

const STIJL: &str = include_str!("schermen.css");

fn html(body: String) -> Response {
    let mut res = body.into_response();
    res.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/html; charset=utf-8"),
    );
    res
}

/// A screen, in a demo (dev mode) with the strip that links to the others. Elsewhere a
/// resident has no use for a link to the werkplek. The strip stays on one line, so the
/// line numbers in error reports remain those of the source file.
pub fn scherm(state: &AppState, pad: &str, pagina: &str) -> Response {
    let strook = if state.auth.dev_auth {
        strook(state, pad)
    } else {
        String::new()
    };
    html(pagina.replacen("<!--schermen-->", &strook, 1))
}

fn strook(state: &AppState, actief: &str) -> String {
    let links: String = schermen(state)
        .map(|s| {
            let hier = if s.pad == actief {
                r#" aria-current="page""#
            } else {
                ""
            };
            format!(r#"<a href="{}"{hier}>{}</a>"#, s.pad, s.naam)
        })
        .collect();
    format!(
        r#"<style>{}</style><nav class="oe-schermen" aria-label="Schermen van de demo"><a class="oe-start" href="/">Alle schermen</a>{links}</nav>"#,
        STIJL.replace('\n', " ")
    )
}

pub fn pagina(state: &AppState) -> Response {
    let kaarten: String = schermen(state)
        .map(|s| {
            format!(
                r#"<li><a href="{}"><span class="voor">{}</span><strong>{}</strong><span>{}</span></a></li>"#,
                s.pad, s.voor, s.naam, s.uitleg
            )
        })
        .collect();
    let inloggen = match (state.auth.dev_auth, state.auth.dev_read_only) {
        (true, true) => "Kies rechtsboven in een scherm door wiens ogen je kijkt. Meekijken kan zonder account; om iets te doen log je in.",
        (true, false) => "Kies rechtsboven in een scherm wie je bent. Een account is niet nodig.",
        _ => "Voor elk scherm log je in met je eigen account.",
    };
    html(
        include_str!("start.html")
            .replacen("<!--kaarten-->", &kaarten, 1)
            .replacen("<!--inloggen-->", inloggen, 1),
    )
}
