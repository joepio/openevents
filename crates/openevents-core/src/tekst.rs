//! Words for full-text search: what a resource says, as folded words.

use serde_json::Value;
use std::{collections::BTreeSet, ops::Bound};

const MAX_WORD: usize = 40;
/// More different words than this in one resource are not indexed.
const MAX_WORDS: usize = 5000;

/// Lower case, without accents: `Één` and `een` meet.
fn fold(c: char, out: &mut String) {
    for c in c.to_lowercase() {
        match c {
            'à'..='å' | 'ā' | 'ă' | 'ą' => out.push('a'),
            'ç' | 'ć' | 'č' => out.push('c'),
            'è'..='ë' | 'ē' | 'ė' | 'ę' | 'ě' => out.push('e'),
            'ğ' => out.push('g'),
            'ì'..='ï' | 'ī' | 'į' | 'ı' => out.push('i'),
            'ł' => out.push('l'),
            'ñ' | 'ń' | 'ň' => out.push('n'),
            'ò'..='ö' | 'ø' | 'ō' | 'ő' => out.push('o'),
            'ř' => out.push('r'),
            'ś' | 'ş' | 'š' | 'ș' => out.push('s'),
            'ţ' | 'ť' | 'ț' => out.push('t'),
            'ù'..='ü' | 'ū' | 'ů' | 'ű' => out.push('u'),
            'ý' | 'ÿ' => out.push('y'),
            'ź' | 'ż' | 'ž' => out.push('z'),
            'ß' => out.push_str("ss"),
            'æ' => out.push_str("ae"),
            'œ' => out.push_str("oe"),
            // A separate accent, after its letter.
            '\u{300}'..='\u{36f}' => {}
            c => out.push(c),
        }
    }
}

fn is_part(c: char) -> bool {
    c.is_alphanumeric() || ('\u{300}'..='\u{36f}').contains(&c)
}

/// The folded words of a text. A single letter is not a word, a single digit is: `Demoplein 3`.
pub fn words(text: &str) -> impl Iterator<Item = String> + '_ {
    text.split(|c| !is_part(c)).filter_map(|w| {
        let mut out = String::new();
        w.chars().take(MAX_WORD).for_each(|c| fold(c, &mut out));
        (out.chars().count() > 1 || out.chars().all(|c| c.is_ascii_digit()) && !out.is_empty())
            .then_some(out)
    })
}

/// Text someone wrote or reads; not an id, a link, a file or a moment.
fn is_text(s: &str) -> bool {
    let b = s.as_bytes();
    let moment = b.len() >= 10
        && b[..10].iter().enumerate().all(|(i, c)| match i {
            4 | 7 => *c == b'-',
            _ => c.is_ascii_digit(),
        })
        && (b.len() == 10 || b[10] == b'T');
    // The type of an action, such as `nl.vng.bezwaar.bezwaar.beslist` in a task.
    let code = !s.contains(char::is_whitespace)
        && ["nl.vng.", "openevents."].iter().any(|p| s.starts_with(p));
    !moment
        && !code
        && !["urn:", "http://", "https://", "data:", "/bijlagen/"]
            .iter()
            .any(|p| s.starts_with(p))
}

/// Every text in a resource, with the name of the top field it is in.
pub fn texts(state: &Value) -> Vec<(&str, &str)> {
    fn walk<'a>(field: &'a str, v: &'a Value, out: &mut Vec<(&'a str, &'a str)>) {
        match v {
            Value::String(s) if is_text(s) => out.push((field, s)),
            Value::Array(l) => l.iter().for_each(|v| walk(field, v, out)),
            Value::Object(o) => o.values().for_each(|v| walk(field, v, out)),
            _ => {}
        }
    }
    let mut out = Vec::new();
    for (k, v) in state.as_object().into_iter().flatten() {
        walk(k, v, &mut out);
    }
    out
}

pub fn word_set(state: &Value) -> BTreeSet<String> {
    let mut out = BTreeSet::new();
    for w in texts(state).into_iter().flat_map(|(_, t)| words(t)) {
        if out.len() >= MAX_WORDS {
            break;
        }
        out.insert(w);
    }
    out
}

/// Is each word of `query` the start of one of `words`?
pub fn has_all(words: &BTreeSet<String>, query: &[String]) -> bool {
    query.iter().all(|q| {
        words
            .range::<str, _>((Bound::Included(q.as_str()), Bound::Unbounded))
            .next()
            .is_some_and(|w| w.starts_with(q))
    })
}

/// About `around` characters on both sides of the first hit, with the field it is in. From
/// the text with the most words of `query`, and then the longest: a sentence says more
/// than a code that happens to match.
pub fn fragment<'a>(
    state: &'a Value,
    query: &[String],
    around: usize,
) -> Option<(&'a str, String)> {
    let count = |text: &str| {
        let found: Vec<String> = words(text).collect();
        query
            .iter()
            .filter(|q| found.iter().any(|w| w.starts_with(*q)))
            .count()
    };
    let (_, field, text) = texts(state)
        .into_iter()
        .map(|(field, text)| (count(text), field, text))
        .filter(|(n, ..)| *n > 0)
        .max_by_key(|(n, _, text)| (*n, text.len()))?;
    let chars: Vec<char> = text.chars().collect();
    let mut start = None;
    for i in 0..=chars.len() {
        match (start, i < chars.len() && is_part(chars[i])) {
            (None, true) => start = Some(i),
            (Some(s), false) => {
                let word: String = chars[s..i].iter().collect();
                if count(&word) > 0 {
                    let (a, b) = (s.saturating_sub(around), (i + around).min(chars.len()));
                    let cut: String = chars[a..b].iter().collect();
                    let cut = cut.split_whitespace().collect::<Vec<_>>().join(" ");
                    let (before, after) = (a > 0, b < chars.len());
                    return Some((
                        field,
                        format!(
                            "{}{cut}{}",
                            if before { "…" } else { "" },
                            if after { "…" } else { "" }
                        ),
                    ));
                }
                start = None;
            }
            _ => {}
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn words_meet_without_case_and_accents() {
        let w: Vec<_> = words("Eén CAFÉ, 't Demoplein-3 e\u{301}e\u{301}n").collect();
        assert_eq!(w, ["een", "cafe", "demoplein", "3", "een"]);
    }

    #[test]
    fn ids_links_and_moments_are_not_text() {
        let s = json!({ "a": "urn:x:geheim", "b": "2026-12-16T10:00:00Z", "c": "https://x.nl/jan",
            "d": { "e": ["dakkapel"] }, "f": 3, "g": "2026-12-16", "h": "nl.vng.bezwaar.beslist" });
        assert_eq!(word_set(&s).into_iter().collect::<Vec<_>>(), ["dakkapel"]);
    }

    #[test]
    fn fragment_shows_the_text_around_the_word() {
        let s = json!({ "a": "gebeld", "tekst": "De eigenaar van het pand is gebeld over de schutting." });
        let f = fragment(&s, &["gebe".into()], 8).unwrap();
        assert_eq!(f, ("tekst", "…pand is gebeld over de…".to_string()));
    }
}
