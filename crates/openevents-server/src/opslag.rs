//! Where files live: an S3 bucket, or a folder on this server. Bijlagen and bestanden both
//! use it. With S3 the browser sends and fetches the bytes itself, with a pre-signed url
//! that holds for a few minutes; the server only signs. Without S3 the server signs its own
//! urls in the same way (HMAC), so a client sees the same flow.
//!
//! S3: `OPENEVENTS_S3_ENDPOINT` (such as `https://s3.eu-central-1.amazonaws.com` or a MinIO),
//! `OPENEVENTS_S3_BUCKET`, `OPENEVENTS_S3_REGION` (default `eu-central-1`),
//! `OPENEVENTS_S3_ACCESS_KEY`, `OPENEVENTS_S3_SECRET_KEY`, and `OPENEVENTS_S3_PATH_STYLE`
//! (`true` for MinIO and most S3 clones). The bucket needs CORS for PUT and GET from the
//! origin of the werkplek.
use std::{path::PathBuf, sync::LazyLock, time::Duration};

use ring::hmac;
use rusty_s3::{Bucket, Credentials, S3Action, UrlStyle};

pub enum Opslag {
    Schijf,
    S3 {
        bucket: Box<Bucket>,
        sleutels: Credentials,
    },
}

pub static OPSLAG: LazyLock<Opslag> = LazyLock::new(|| {
    let v = |k: &str| std::env::var(k).ok().filter(|s| !s.is_empty());
    match (v("OPENEVENTS_S3_ENDPOINT"), v("OPENEVENTS_S3_BUCKET")) {
        (Some(e), Some(b)) => {
            let stijl = if v("OPENEVENTS_S3_PATH_STYLE").as_deref() == Some("true") {
                UrlStyle::Path
            } else {
                UrlStyle::VirtualHost
            };
            let regio = v("OPENEVENTS_S3_REGION").unwrap_or_else(|| "eu-central-1".into());
            let bucket = Bucket::new(
                e.parse().expect("OPENEVENTS_S3_ENDPOINT is no url"),
                stijl,
                b,
                regio,
            )
            .expect("S3 bucket");
            let sleutels = Credentials::new(
                v("OPENEVENTS_S3_ACCESS_KEY").unwrap_or_default(),
                v("OPENEVENTS_S3_SECRET_KEY").unwrap_or_default(),
            );
            tracing::info!("files in S3");
            Opslag::S3 {
                bucket: Box::new(bucket),
                sleutels,
            }
        }
        _ => Opslag::Schijf,
    }
});

/// The key of this server for its own signed urls. Set `OPENEVENTS_BESTANDEN_SLEUTEL` when
/// more than one server shares a folder; otherwise a new one at every start is fine (an url
/// holds for minutes).
static SLEUTEL: LazyLock<hmac::Key> = LazyLock::new(|| {
    let geheim = std::env::var("OPENEVENTS_BESTANDEN_SLEUTEL")
        .map(String::into_bytes)
        .unwrap_or_else(|_| uuid::Uuid::new_v4().as_bytes().repeat(2));
    hmac::Key::new(hmac::HMAC_SHA256, &geheim)
});

static HTTP: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .expect("http client")
});

fn data() -> PathBuf {
    PathBuf::from(std::env::var("OPENEVENTS_DATA").unwrap_or_else(|_| "data".into()))
}

/// A key such as `bijlagen/<id>` or `bestanden/<id>` as a path on this server.
fn pad(sleutel: &str) -> PathBuf {
    match sleutel.split_once('/') {
        Some(("bijlagen", rest)) => std::env::var("OPENEVENTS_BIJLAGEN")
            .map(PathBuf::from)
            .unwrap_or_else(|_| data().join("bijlagen"))
            .join(rest),
        _ => data().join(sleutel),
    }
}

const KORT: Duration = Duration::from_secs(60);

impl Opslag {
    pub fn is_s3(&self) -> bool {
        matches!(self, Opslag::S3 { .. })
    }

    pub async fn zet(&self, sleutel: &str, bytes: Vec<u8>) -> Result<(), String> {
        match self {
            Opslag::Schijf => {
                let p = pad(sleutel);
                if let Some(d) = p.parent() {
                    tokio::fs::create_dir_all(d)
                        .await
                        .map_err(|e| e.to_string())?;
                }
                tokio::fs::write(p, bytes).await.map_err(|e| e.to_string())
            }
            Opslag::S3 { bucket, sleutels } => {
                let url = bucket.put_object(Some(sleutels), sleutel).sign(KORT);
                let r = HTTP
                    .put(url)
                    .body(bytes)
                    .send()
                    .await
                    .map_err(|e| e.to_string())?;
                r.error_for_status().map(|_| ()).map_err(|e| e.to_string())
            }
        }
    }

    pub async fn haal(&self, sleutel: &str) -> Option<Vec<u8>> {
        match self {
            Opslag::Schijf => tokio::fs::read(pad(sleutel)).await.ok(),
            Opslag::S3 { bucket, sleutels } => {
                let url = bucket.get_object(Some(sleutels), sleutel).sign(KORT);
                let r = HTTP.get(url).send().await.ok()?.error_for_status().ok()?;
                r.bytes().await.ok().map(|b| b.to_vec())
            }
        }
    }

    /// The size of what is stored, if anything is.
    pub async fn grootte(&self, sleutel: &str) -> Option<u64> {
        match self {
            Opslag::Schijf => tokio::fs::metadata(pad(sleutel))
                .await
                .ok()
                .map(|m| m.len()),
            Opslag::S3 { bucket, sleutels } => {
                let url = bucket.head_object(Some(sleutels), sleutel).sign(KORT);
                let r = HTTP.head(url).send().await.ok()?.error_for_status().ok()?;
                r.headers()
                    .get("content-length")?
                    .to_str()
                    .ok()?
                    .parse()
                    .ok()
            }
        }
    }

    pub async fn wis(&self, sleutel: &str) {
        match self {
            Opslag::Schijf => {
                let _ = tokio::fs::remove_file(pad(sleutel)).await;
            }
            Opslag::S3 { bucket, sleutels } => {
                let url = bucket.delete_object(Some(sleutels), sleutel).sign(KORT);
                let _ = HTTP.delete(url).send().await;
            }
        }
    }

    /// An url to send the bytes to with PUT, for `geldig`. `eigen` is this server's own url
    /// for the object, used without S3.
    pub fn upload_url(&self, sleutel: &str, eigen: &str, geldig: Duration) -> String {
        match self {
            Opslag::Schijf => onderteken("PUT", eigen, geldig),
            Opslag::S3 { bucket, sleutels } => bucket
                .put_object(Some(sleutels), sleutel)
                .sign(geldig)
                .to_string(),
        }
    }

    /// An url to fetch the bytes, for `geldig`, served with this type and file name.
    pub fn download_url(
        &self,
        sleutel: &str,
        eigen: &str,
        soort: &str,
        naam: &str,
        geldig: Duration,
    ) -> String {
        match self {
            Opslag::Schijf => onderteken("GET", eigen, geldig),
            Opslag::S3 { bucket, sleutels } => {
                let mut a = bucket.get_object(Some(sleutels), sleutel);
                a.query_mut()
                    .insert("response-content-type", soort.to_string());
                a.query_mut().insert(
                    "response-content-disposition",
                    format!("inline; filename=\"{}\"", veilige_naam(naam)),
                );
                a.query_mut()
                    .insert("response-cache-control", "private, no-store".to_string());
                a.sign(geldig).to_string()
            }
        }
    }
}

/// A file name for a header: plain ASCII, no quotes.
pub fn veilige_naam(naam: &str) -> String {
    naam.chars()
        .map(|c| {
            if c.is_ascii_graphic() && c != '"' && c != '\\' || c == ' ' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

fn handtekening(methode: &str, pad: &str, tot: i64) -> String {
    let t = hmac::sign(&SLEUTEL, format!("{methode} {pad} {tot}").as_bytes());
    t.as_ref().iter().map(|b| format!("{b:02x}")).collect()
}

fn onderteken(methode: &str, pad: &str, geldig: Duration) -> String {
    let tot = chrono::Utc::now().timestamp() + geldig.as_secs() as i64;
    format!(
        "{pad}?tot={tot}&handtekening={}",
        handtekening(methode, pad, tot)
    )
}

/// Whether an url that this server signed for `methode` on `pad` still holds.
pub fn klopt(methode: &str, pad: &str, tot: i64, gegeven: &str) -> bool {
    if tot < chrono::Utc::now().timestamp() {
        return false;
    }
    let verwacht = handtekening(methode, pad, tot);
    // In constant time.
    verwacht.len() == gegeven.len()
        && verwacht
            .bytes()
            .zip(gegeven.bytes())
            .fold(0u8, |a, (x, y)| a | (x ^ y))
            == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn een_eigen_url_klopt_alleen_voor_dezelfde_methode_en_hetzelfde_pad() {
        let url = onderteken("PUT", "/bestanden/x/inhoud", Duration::from_secs(60));
        let (_, q) = url.split_once('?').unwrap();
        let tot: i64 = q
            .split('&')
            .next()
            .unwrap()
            .trim_start_matches("tot=")
            .parse()
            .unwrap();
        let h = q.split("handtekening=").nth(1).unwrap();
        assert!(klopt("PUT", "/bestanden/x/inhoud", tot, h));
        assert!(!klopt("GET", "/bestanden/x/inhoud", tot, h));
        assert!(!klopt("PUT", "/bestanden/y/inhoud", tot, h));
        assert!(!klopt("PUT", "/bestanden/x/inhoud", tot + 1, h));
        assert!(!klopt(
            "PUT",
            "/bestanden/x/inhoud",
            chrono::Utc::now().timestamp() - 1,
            &handtekening(
                "PUT",
                "/bestanden/x/inhoud",
                chrono::Utc::now().timestamp() - 1
            )
        ));
    }

    #[test]
    fn een_s3_url_is_ondertekend_en_verloopt() {
        let bucket = Bucket::new(
            "http://127.0.0.1:9000".parse().unwrap(),
            UrlStyle::Path,
            "oe",
            "eu-central-1",
        )
        .unwrap();
        let s = Opslag::S3 {
            bucket: Box::new(bucket),
            sleutels: Credentials::new("k", "g"),
        };
        let u = s.upload_url(
            "bestanden/x",
            "/bestanden/x/inhoud",
            Duration::from_secs(900),
        );
        assert!(
            u.starts_with("http://127.0.0.1:9000/oe/bestanden/x?"),
            "{u}"
        );
        assert!(
            u.contains("X-Amz-Signature=") && u.contains("X-Amz-Expires=900"),
            "{u}"
        );
        let d = s.download_url(
            "bestanden/x",
            "",
            "application/pdf",
            "a\"b.pdf",
            Duration::from_secs(300),
        );
        assert!(d.contains("response-content-type=application%2Fpdf"), "{d}");
        assert!(d.contains("a_b.pdf"), "{d}");
    }
}
