use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use openevents_core::kv::{KvStore, RedbStore};
use openevents_core::{Actor, Register};
use openevents_server::auth::{AuthConfig, Tickets};
use openevents_server::{meldingen, router, AppState};
use tower_http::cors::CorsLayer;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;

#[tokio::main]
async fn main() {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .with(meldingen::Logfouten)
        .init();
    // First, so that a failing start is reported too.
    if let Some(c) = meldingen::Config::from_env() {
        let c = c.expect("OPENEVENTS_SENTRY_DSN");
        tracing::info!("fouten en feedback naar Sentry, omgeving {}", c.omgeving);
        meldingen::start(c);
    }

    let data_dir =
        PathBuf::from(std::env::var("OPENEVENTS_DATA").unwrap_or_else(|_| "data".into()));
    std::fs::create_dir_all(&data_dir).expect("create data dir");
    let store: Arc<dyn KvStore> =
        Arc::new(RedbStore::open(&data_dir.join("openevents.redb")).expect("open store"));
    // OPENEVENTS_RESTORE: load a backup into an empty store before anything else.
    if let Ok(file) = std::env::var("OPENEVENTS_RESTORE") {
        match openevents_server::backup::restore(store.as_ref(), std::path::Path::new(&file)) {
            Ok(n) => tracing::info!("restored {n} keys from {file}"),
            Err(e) => tracing::warn!("restore from {file} skipped: {e}"),
        }
    }
    let register = Arc::new(Register::open(store.clone()).expect("open register"));
    // OPENEVENTS_BACKUP_DIR: a consistent backup every OPENEVENTS_BACKUP_HOURS (24); last 7 kept.
    if let Ok(dir) = std::env::var("OPENEVENTS_BACKUP_DIR") {
        let hours: u64 = std::env::var("OPENEVENTS_BACKUP_HOURS")
            .ok()
            .and_then(|h| h.parse().ok())
            .unwrap_or(24);
        std::fs::create_dir_all(&dir).expect("create backup dir");
        tokio::spawn(openevents_server::backup::keep_backing_up(
            store.clone(),
            PathBuf::from(dir),
            std::time::Duration::from_secs(hours.max(1) * 3600),
        ));
    }

    // Shared schemas: OPENEVENTS_SCHEMAS, or a `schemas` directory next to the profiles.
    let schemas = Arc::new(match std::env::var("OPENEVENTS_SCHEMAS") {
        Ok(d) => openevents_server::schemas::Schemas::new(Some(PathBuf::from(d))),
        Err(_) => openevents_server::schemas::Schemas::new(
            std::env::var("OPENEVENTS_PROFILES")
                .ok()
                .map(|p| PathBuf::from(p).join("../schemas"))
                .filter(|p| p.is_dir()),
        ),
    });

    // Profiles in OPENEVENTS_PROFILES (a directory of .json files) are installed at start.
    if let Ok(dir) = std::env::var("OPENEVENTS_PROFILES") {
        let system = Actor {
            id: "urn:openevents:system".into(),
            claims: serde_json::json!({}),
            admin: true,
        };
        for entry in std::fs::read_dir(&dir)
            .expect("read profiles dir")
            .flatten()
        {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            let raw: serde_json::Value =
                serde_json::from_slice(&std::fs::read(&path).expect("read profile"))
                    .expect("profile is JSON");
            let id = raw["id"].as_str().unwrap_or_default().to_string();
            let raw = match schemas.resolve_profile(raw).await {
                Ok(r) => r,
                Err(e) => panic!("profile {}: {e}", path.display()),
            };
            match register.put_profile(&system, &id, raw) {
                Ok(_) => tracing::info!("profile {id} installed from {}", path.display()),
                Err(e) => panic!("profile {} is invalid: {e:?}", path.display()),
            }
        }
    }

    let auth = AuthConfig::from_env();
    if let Some(oidc) = &auth.oidc {
        match oidc.refresh().await {
            Ok(n) => tracing::info!("OIDC: {n} signing keys loaded"),
            // Not fatal: the IdP may come up later; keys are fetched on the first token.
            Err(e) => tracing::warn!("OIDC: could not load keys yet: {e}"),
        }
    }
    if auth.jwt_secret.is_none() && !auth.dev_auth && auth.oidc.is_none() {
        tracing::warn!("no OIDC, no OPENEVENTS_JWT_SECRET and no OPENEVENTS_DEV_AUTH: every request will be unauthorized");
    }
    let notificaties: Vec<_> = openevents_server::notificaties::NotificatiesConfig::all_from_env()
        .into_iter()
        .map(Arc::new)
        .collect();
    for n in &notificaties {
        if n.subscribe.is_some() {
            tokio::spawn(n.clone().keep_subscribed());
        }
        if let Some(api) = n.import_zaken.clone() {
            let (n, register) = (n.clone(), register.clone());
            tokio::spawn(async move {
                match openevents_server::notificaties::import_zaken(&n, &register, &api).await {
                    Ok((seen, stored)) => {
                        tracing::info!("import from {api}: {seen} zaken, {stored} events stored")
                    }
                    Err(e) => tracing::warn!("import from {api}: {e}"),
                }
            });
        }
    }
    {
        // Bewaartermijnen (`retention` in the profiles): purge what expired, hourly.
        let register = register.clone();
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(std::time::Duration::from_secs(3600));
            loop {
                tick.tick().await;
                match register.sweep(chrono::Utc::now()).await {
                    Ok(p) if !p.is_empty() => {
                        openevents_server::metrics::purged(p.len());
                        tracing::info!("retention: purged {} resources", p.len())
                    }
                    Ok(_) => {}
                    Err(e) => tracing::warn!("retention sweep: {e}"),
                }
            }
        });
    }
    let state = AppState {
        register,
        auth,
        tickets: Arc::new(Tickets::default()),
        notificaties,
        schemas,
        modules: openevents_server::modules::from_env(),
        // A mistake in who may ask what stops the start; it never falls back.
        brp: openevents_server::brp::Brp::from_env().map(|b| Arc::new(b.expect("OPENEVENTS_BRP"))),
        dso: openevents_server::dso::Dso::from_env().map(|d| {
            let d = d.expect("OPENEVENTS_DSO");
            tracing::info!("DSO-koppeling aan");
            Arc::new(d)
        }),
        klantinteracties: openevents_server::klantinteracties::Upstream::from_env().map(|u| {
            tracing::info!("Klantinteracties: ertussen, Open Klant op {}", u.base);
            Arc::new(u)
        }),
    };
    openevents_server::modules::install(&state).await;
    tokio::spawn(openevents_server::modules::run_reactions(state.clone()));
    tokio::spawn(openevents_server::modules::run_wekkers(state.clone()));
    openevents_server::dso::start(&state);
    let app = router(state).layer(CorsLayer::permissive());

    let addr: SocketAddr = std::env::var("OPENEVENTS_ADDR")
        .unwrap_or_else(|_| "0.0.0.0:8080".into())
        .parse()
        .expect("OPENEVENTS_ADDR");
    tracing::info!("OpenEvents listening on {addr}");
    let listener = tokio::net::TcpListener::bind(addr).await.expect("bind");
    axum::serve(listener, app).await.expect("serve");
}
