//! Run the fictional BRP: `cargo run -p openevents-brp-proef`.
use openevents_brp_proef::{router, AUTORISATIE, PAD, SLEUTEL};

#[tokio::main]
async fn main() {
    let addr = std::env::var("BRP_PROEF_ADDR").unwrap_or_else(|_| "127.0.0.1:8214".into());
    let listener = tokio::net::TcpListener::bind(&addr).await.expect("bind");
    println!("fictieve BRP op http://{addr}{PAD}");
    axum::serve(listener, router(SLEUTEL, AUTORISATIE))
        .await
        .expect("serve");
}
