//! Run the fictional DSO-LV: `cargo run -p openevents-dso-proef`. With
//! `DSO_PROEF_AFLEVEREN` (an OpenEvents `/dso/verzoeknotificatie` URL) and
//! `DSO_PROEF_AFLEVERSLEUTEL` it sends triggerberichten there.
use openevents_dso_proef::{router, SLEUTEL};

#[tokio::main]
async fn main() {
    let addr = std::env::var("DSO_PROEF_ADDR").unwrap_or_else(|_| "127.0.0.1:8215".into());
    let afleveren = std::env::var("DSO_PROEF_AFLEVEREN").ok().map(|u| {
        (
            u,
            std::env::var("DSO_PROEF_AFLEVERSLEUTEL").unwrap_or_default(),
        )
    });
    let listener = tokio::net::TcpListener::bind(&addr).await.expect("bind");
    println!("fictief DSO-LV op http://{addr} (sleutel {SLEUTEL})");
    axum::serve(listener, router(SLEUTEL, afleveren))
        .await
        .expect("serve");
}
