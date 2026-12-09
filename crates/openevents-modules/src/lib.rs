//! Modulehost: domain logic per zaaktype, as real code in a sandbox (docs/modules.md).
//!
//! A profile says what there is and who may do what. A module says what happens: it
//! has up to three hooks, each JSON in, JSON out:
//!
//! - `verwerk(handeling)`: a handeling comes in (`bezwaar.ingediend`); the module checks
//!   it and returns the commits, or `{ "weiger": "reden" }`.
//! - `reageer(event)`: something happened; the module returns new handelingen (send a
//!   bericht, start a taak).
//! - `wekker(wekker)`: a moment it asked for has come (the beslistermijn ends).
//!
//! Modules are JavaScript, run by `js-runner.wasm` (a JS engine compiled to WASI) in
//! wasmtime: a fuel limit, a memory limit, no files, no network, no environment, and a
//! clock and randomness that the host sets. The same input gives the same output, so a
//! module can be tested by replaying events.

use std::collections::HashMap;
use std::path::Path;
use std::time::Duration;

use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use std::sync::Arc;
use wasmtime::{Caller, Config, Engine, Linker, Module, Store, StoreLimits, StoreLimitsBuilder};
use wasmtime_wasi::p1::WasiP1Ctx;
use wasmtime_wasi::p2::pipe::{MemoryInputPipe, MemoryOutputPipe};
use wasmtime_wasi::{HostMonotonicClock, HostWallClock, WasiCtxBuilder};

#[derive(Debug, thiserror::Error)]
pub enum ModuleError {
    #[error("unknown module {0}")]
    Unknown(String),
    #[error("module {module}: {message}")]
    Failed { module: String, message: String },
    #[error("loading modules: {0}")]
    Load(String),
}

/// What a module says about itself (`module.json`).
#[derive(Debug, Clone)]
pub struct Manifest {
    pub id: String,
    pub version: String,
    pub title: Option<String>,
    /// The profile whose handelingen this module decides on.
    pub profile: Option<String>,
    /// Handelingen (CloudEvent types) that go through `verwerk`.
    pub verwerkt: Vec<String>,
    /// Event types (or prefixes ending in `.`) that go to `reageer`.
    pub reageert: Vec<String>,
    /// Other profiles whose types the module writes on its own authority, next to its
    /// own profile and the basis profile (wekkers, berichten, taken).
    pub schrijft: Vec<String>,
    /// Who the module is when it acts itself (reageer, wekker).
    pub actor: String,
    pub claims: Value,
    pub raw: Value,
}

impl Manifest {
    pub fn parse(raw: Value) -> Result<Manifest, ModuleError> {
        let s = |k: &str| raw[k].as_str().map(String::from);
        let list = |k: &str| {
            raw[k]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|v| v.as_str().map(String::from))
                .collect::<Vec<_>>()
        };
        let id = s("id").ok_or_else(|| ModuleError::Load("module.json needs an id".into()))?;
        Ok(Manifest {
            version: s("version").unwrap_or_else(|| "0.0.0".into()),
            title: s("title"),
            profile: s("profile"),
            verwerkt: list("verwerkt"),
            reageert: list("reageert"),
            schrijft: list("schrijft"),
            actor: s("actor").unwrap_or_else(|| format!("urn:openevents:module:{id}")),
            claims: raw
                .get("claims")
                .cloned()
                .unwrap_or_else(|| json!({ "rol": "systeem" })),
            id,
            raw,
        })
    }

    pub fn reacts_to(&self, ty: &str) -> bool {
        self.reageert
            .iter()
            .any(|r| r == ty || (r.ends_with('.') && ty.starts_with(r.as_str())))
    }

    /// The profiles whose types this module writes on its own authority.
    pub fn profiles(&self) -> Vec<String> {
        let mut v: Vec<String> = self.profile.iter().cloned().collect();
        v.extend(self.schrijft.iter().cloned());
        v.push(BASIS_PROFILE.into());
        v
    }

    /// The CloudEvent `source` of what the module does itself.
    pub fn source(&self) -> String {
        format!("urn:openevents:module:{}", self.id)
    }
}

/// The profile every module may write: wekkers, berichten and taken
/// (`basis.json`, installed by the server when modules are on).
pub const BASIS_PROFILE: &str = "openevents.basis";
pub const BASIS_PROFILE_JSON: &str = include_str!("basis.json");

/// What every module gets before its own code: dates and termijnen (with Dutch public
/// holidays), commit helpers, wekkers, berichten, taken and `query` / `stand`.
pub const PRELUDE: &str = include_str!("prelude.js");

/// What a module may ask the host while it runs (`stand`, `query`): request in, answer
/// out, both JSON. The host decides with whose rights.
pub type Services = Arc<dyn Fn(&Value) -> Value + Send + Sync>;

/// The hooks a module may have.
pub const HOOKS: &[&str] = &["verwerk", "reageer", "wekker", "mogelijk", "vraag"];

/// At most this many host calls per hook.
const MAX_HOST_CALLS: usize = 100;

pub struct LoadedModule {
    pub manifest: Manifest,
    /// The module's own profile (`profiel.json` next to `module.json`), if it has one.
    pub profile: Option<Value>,
    pub dir: Option<std::path::PathBuf>,
    source: String,
}

/// Limits per hook call.
#[derive(Clone, Copy)]
pub struct Limits {
    pub fuel: u64,
    pub memory_bytes: usize,
    pub output_bytes: usize,
}

impl Default for Limits {
    fn default() -> Self {
        Limits {
            fuel: 2_000_000_000,
            memory_bytes: 128 << 20,
            output_bytes: 1 << 20,
        }
    }
}

pub struct ModuleHost {
    engine: Engine,
    runner: Module,
    linker: Linker<Sandbox>,
    modules: HashMap<String, LoadedModule>,
    pub limits: Limits,
}

struct Sandbox {
    wasi: WasiP1Ctx,
    limits: StoreLimits,
    services: Option<Services>,
    answer: Vec<u8>,
    calls: usize,
}

fn host_call(mut caller: Caller<'_, Sandbox>, ptr: i32, len: i32) -> i32 {
    let Some(mem) = caller.get_export("memory").and_then(|e| e.into_memory()) else {
        return -1;
    };
    let mut buf = vec![0u8; len.max(0) as usize];
    if mem.read(&caller, ptr as usize, &mut buf).is_err() {
        return -1;
    }
    let s = caller.data_mut();
    s.calls += 1;
    let answer = if s.calls > MAX_HOST_CALLS {
        json!({ "fout": format!("meer dan {MAX_HOST_CALLS} vragen aan de host") })
    } else {
        match (serde_json::from_slice::<Value>(&buf), &s.services) {
            (Err(e), _) => json!({ "fout": format!("vraag: {e}") }),
            (Ok(_), None) => json!({ "fout": "de host beantwoordt hier geen vragen" }),
            (Ok(req), Some(f)) => f(&req),
        }
    };
    s.answer = answer.to_string().into_bytes();
    s.answer.len() as i32
}

fn host_result(mut caller: Caller<'_, Sandbox>, ptr: i32) {
    let Some(mem) = caller.get_export("memory").and_then(|e| e.into_memory()) else {
        return;
    };
    let answer = std::mem::take(&mut caller.data_mut().answer);
    let _ = mem.write(&mut caller, ptr as usize, &answer);
}

/// The clock inside the sandbox: stands still at the moment the host chose.
struct FixedClock(Duration);

impl HostWallClock for FixedClock {
    fn resolution(&self) -> Duration {
        Duration::from_millis(1)
    }
    fn now(&self) -> Duration {
        self.0
    }
}

impl HostMonotonicClock for FixedClock {
    fn resolution(&self) -> u64 {
        1_000_000
    }
    fn now(&self) -> u64 {
        self.0.as_nanos() as u64
    }
}

impl ModuleHost {
    /// A host with the JS runner (`js-runner.wasm`, see modules/js-runner).
    pub fn new(js_runner_wasm: &[u8]) -> Result<ModuleHost, ModuleError> {
        let mut config = Config::new();
        config.consume_fuel(true);
        let engine = Engine::new(&config).map_err(|e| ModuleError::Load(e.to_string()))?;
        let runner =
            Module::new(&engine, js_runner_wasm).map_err(|e| ModuleError::Load(e.to_string()))?;
        let mut linker: Linker<Sandbox> = Linker::new(&engine);
        wasmtime_wasi::p1::add_to_linker_sync(&mut linker, |s: &mut Sandbox| &mut s.wasi)
            .map_err(|e| ModuleError::Load(e.to_string()))?;
        linker
            .func_wrap("openevents", "call", host_call)
            .map_err(|e| ModuleError::Load(e.to_string()))?;
        linker
            .func_wrap("openevents", "result", host_result)
            .map_err(|e| ModuleError::Load(e.to_string()))?;
        Ok(ModuleHost {
            engine,
            runner,
            linker,
            modules: HashMap::new(),
            limits: Limits::default(),
        })
    }

    /// Add a module from its manifest and JavaScript source.
    pub fn add(&mut self, manifest: Value, source: String) -> Result<&Manifest, ModuleError> {
        self.add_with(manifest, source, None, None)
    }

    /// Add a module with its own profile: the handelingen there with `"module": <id>`
    /// are the ones it decides on.
    pub fn add_with(
        &mut self,
        manifest: Value,
        source: String,
        profile: Option<Value>,
        dir: Option<std::path::PathBuf>,
    ) -> Result<&Manifest, ModuleError> {
        let mut manifest = Manifest::parse(manifest)?;
        if let Some(p) = &profile {
            if manifest.profile.is_none() {
                manifest.profile = p["id"].as_str().map(String::from);
            }
            for (name, a) in p["actions"].as_object().into_iter().flatten() {
                if a["module"].as_str() == Some(manifest.id.as_str())
                    && !manifest.verwerkt.contains(name)
                {
                    manifest.verwerkt.push(name.clone());
                }
            }
        }
        let id = manifest.id.clone();
        self.modules.insert(
            id.clone(),
            LoadedModule {
                manifest,
                profile,
                dir,
                source,
            },
        );
        Ok(&self.modules[&id].manifest)
    }

    /// The loaded modules with their own profiles and directories.
    pub fn loaded(&self) -> impl Iterator<Item = &LoadedModule> {
        self.modules.values()
    }

    /// Every subdirectory with a `module.json` and a `module.js`.
    pub fn load_dir(&mut self, dir: &Path) -> Result<Vec<String>, ModuleError> {
        let mut ids = Vec::new();
        let entries = std::fs::read_dir(dir).map_err(|e| ModuleError::Load(e.to_string()))?;
        let mut paths: Vec<_> = entries.flatten().map(|e| e.path()).collect();
        paths.sort();
        for p in paths {
            let (m, js) = (p.join("module.json"), p.join("module.js"));
            if !m.exists() || !js.exists() {
                continue;
            }
            let read = |f: &Path| {
                std::fs::read_to_string(f).map_err(|e| ModuleError::Load(format!("{f:?}: {e}")))
            };
            let manifest: Value = serde_json::from_str(&read(&m)?)
                .map_err(|e| ModuleError::Load(format!("{m:?}: {e}")))?;
            let pf = p.join("profiel.json");
            let profile = if pf.exists() {
                Some(
                    serde_json::from_str(&read(&pf)?)
                        .map_err(|e| ModuleError::Load(format!("{pf:?}: {e}")))?,
                )
            } else {
                None
            };
            let id = self
                .add_with(manifest, read(&js)?, profile, Some(p.clone()))?
                .id
                .clone();
            ids.push(id);
        }
        Ok(ids)
    }

    pub fn manifests(&self) -> impl Iterator<Item = &Manifest> {
        self.modules.values().map(|m| &m.manifest)
    }

    pub fn get(&self, id: &str) -> Option<&Manifest> {
        self.modules.get(id).map(|m| &m.manifest)
    }

    /// The module that decides on this handeling, if any.
    pub fn decider(&self, ty: &str) -> Option<&Manifest> {
        self.manifests()
            .find(|m| m.verwerkt.iter().any(|b| b == ty))
    }

    /// Run one hook. `nu` is the module's clock. `Ok(Value::Null)` when the module has
    /// no such hook or returns nothing.
    pub fn call(
        &self,
        module: &str,
        hook: &str,
        input: &Value,
        nu: DateTime<Utc>,
    ) -> Result<Value, ModuleError> {
        self.call_with(module, hook, input, nu, None)
    }

    /// [`ModuleHost::call`] with host services: what `stand` and `query` answer.
    pub fn call_with(
        &self,
        module: &str,
        hook: &str,
        input: &Value,
        nu: DateTime<Utc>,
        services: Option<Services>,
    ) -> Result<Value, ModuleError> {
        let m = self
            .modules
            .get(module)
            .ok_or_else(|| ModuleError::Unknown(module.into()))?;
        let fail = |message: String| ModuleError::Failed {
            module: module.into(),
            message,
        };
        // The module runs in its own function scope, so its names may shadow the
        // prelude's; its hooks are handed out through `__haak`.
        let source = format!(
            "const MODULE = {};\n{PRELUDE}\n(function () {{\n{}\n;globalThis.__haak = {{ {} }};\n}})();\n\
             function __roep(v) {{ const f = globalThis.__haak[v.haak]; return f ? f(v.invoer) : undefined; }}\n",
            json!(m.manifest.id),
            m.source,
            HOOKS
                .iter()
                .map(|h| format!("{h}: typeof {h} === 'function' ? {h} : null"))
                .collect::<Vec<_>>()
                .join(", ")
        );
        let request = json!({ "source": source, "hook": "__roep",
            "input": { "haak": hook, "invoer": input } });
        let stdout = MemoryOutputPipe::new(self.limits.output_bytes);
        let stderr = MemoryOutputPipe::new(16 * 1024);
        let since_epoch = Duration::from_millis(nu.timestamp_millis().max(0) as u64);
        let wasi = WasiCtxBuilder::new()
            .stdin(MemoryInputPipe::new(request.to_string()))
            .stdout(stdout.clone())
            .stderr(stderr.clone())
            .wall_clock(FixedClock(since_epoch))
            .monotonic_clock(FixedClock(since_epoch))
            .secure_random(wasmtime_wasi::Deterministic::new(vec![42; 32]))
            .insecure_random(wasmtime_wasi::Deterministic::new(vec![7; 32]))
            .build_p1();
        let limits = StoreLimitsBuilder::new()
            .memory_size(self.limits.memory_bytes)
            .build();
        let mut store = Store::new(
            &self.engine,
            Sandbox {
                wasi,
                limits,
                services,
                answer: Vec::new(),
                calls: 0,
            },
        );
        store.limiter(|s| &mut s.limits);
        store
            .set_fuel(self.limits.fuel)
            .map_err(|e| fail(e.to_string()))?;
        let instance = self
            .linker
            .instantiate(&mut store, &self.runner)
            .map_err(|e| fail(e.to_string()))?;
        let start = instance
            .get_typed_func::<(), ()>(&mut store, "_start")
            .map_err(|e| fail(e.to_string()))?;
        if let Err(e) = start.call(&mut store, ()) {
            // A normal exit is an error value too; anything else is a real trap.
            let exited = e
                .downcast_ref::<wasmtime_wasi::I32Exit>()
                .is_some_and(|x| x.0 == 0);
            if !exited {
                let out_of_fuel = store.get_fuel().map(|f| f == 0).unwrap_or(false);
                // A panic in the engine leaves its message on stderr; the trap itself
                // says only where it happened.
                let said = String::from_utf8_lossy(&stderr.contents())
                    .trim()
                    .to_string();
                return Err(fail(if out_of_fuel {
                    "took too long (fuel used up)".into()
                } else if !said.is_empty() {
                    format!("engine crashed: {said}")
                } else {
                    format!("{e:#}")
                }));
            }
        }
        let bytes = stdout.contents();
        let out: Value =
            serde_json::from_slice(&bytes).map_err(|e| fail(format!("no JSON answer ({e})")))?;
        if let Some(msg) = out["fout"].as_str() {
            return Err(fail(msg.to_string()));
        }
        Ok(out["uitkomst"].clone())
    }
}
