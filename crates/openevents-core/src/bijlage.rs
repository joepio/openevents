//! Files that a resource refers to by url: `/bijlagen/{id}` and `/bestanden/{id}`. The
//! register does not hold the bytes, only which resources point to a file, so that a file
//! is as visible as what it hangs under.

use serde_json::Value;

/// The start of a file url, and how long its id is.
const SOORTEN: [(&str, usize); 2] = [("/bijlagen/", 32), ("/bestanden/", 36)];

fn id_teken(b: u8) -> bool {
    b.is_ascii_digit() || (b'a'..=b'f').contains(&b) || b == b'-'
}

/// Whether this text is a file url and nothing else.
pub fn is_url(s: &str) -> bool {
    SOORTEN.iter().any(|(begin, n)| {
        s.strip_prefix(begin)
            .is_some_and(|id| id.len() == *n && id.bytes().all(id_teken))
    })
}

fn walk<'a>(v: &'a Value, doe: &mut impl FnMut(&'a str)) {
    match v {
        Value::String(s) => doe(s),
        Value::Array(a) => a.iter().for_each(|x| walk(x, doe)),
        Value::Object(o) => o.values().for_each(|x| walk(x, doe)),
        _ => {}
    }
}

/// The files this value refers to: only a field or list item that is a url as a whole.
pub fn verwijzingen(v: &Value) -> Vec<&str> {
    let mut out = Vec::new();
    walk(v, &mut |s| {
        if is_url(s) {
            out.push(s);
        }
    });
    out
}

/// Every file url anywhere in the texts of this value, also inside a longer text: a module
/// may cut a url out of it.
pub fn genoemd(v: &Value) -> Vec<String> {
    let mut out = Vec::new();
    walk(v, &mut |s| {
        for (begin, n) in SOORTEN {
            for (i, _) in s.match_indices(begin) {
                if let Some(url) = s.get(i..i + begin.len() + n).filter(|u| is_url(u)) {
                    out.push(url.to_string());
                }
            }
        }
    });
    out.sort();
    out.dedup();
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn urls_in_a_value() {
        let a = "/bijlagen/0123456789abcdef0123456789abcdef";
        let b = "/bestanden/01234567-89ab-cdef-0123-456789abcdef";
        let v = json!({ "fotos": [a], "diep": [{ "inhoud": b }], "tekst": format!("zie {a}."), "fout": "/bijlagen/abc" });
        let mut l = verwijzingen(&v);
        l.sort();
        assert_eq!(l, [b, a]);
        assert_eq!(genoemd(&v), [b, a]);
        assert_eq!(genoemd(&json!({ "tekst": format!("zie {a}é") })), [a]);
        assert!(verwijzingen(&json!({ "tekst": format!("zie {a}") })).is_empty());
        assert!(genoemd(&json!("/bijlagen/é")).is_empty());
    }
}
