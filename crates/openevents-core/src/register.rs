//! The register: log, idempotency, commits, actions, rules and reads.
//!
//! OpenEvents is the read side of a CQRS architecture (docs/architectuur.md). Writes
//! are facts; the register only checks what keeps the log trustworthy: the schema,
//! the action and its rule, idempotency and `previousCommit`. Every event is a commit
//! (ADR-0008); the state of a resource is its commits applied in order.

use std::cell::{Cell, RefCell};
use std::collections::{BTreeSet, HashMap};
use std::sync::{Arc, RwLock};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::{broadcast, Mutex};

use crate::bijlage;
use crate::cql2::{self, Access, ActorContext, Expr, Refs};
use crate::kv::{prefix_end, KvError, KvStore, Op};
use crate::profile::{self, Action, CommitOp, CommitSpec, Profile, SubjectType};
use crate::tekst;

pub const TYPE_COMMIT: &str = "json.commit";
pub const TYPE_TRANSACTION: &str = "json.commit.transaction";
pub const MAX_COMMITS: usize = 100;
pub const MAX_PAGE: usize = 100;

/// Who is calling: an id (URI) from the token, its claims, and whether it is a
/// register administrator (may register profiles and bypasses rules).
#[derive(Debug, Clone)]
pub struct Actor {
    pub id: String,
    pub claims: Value,
    pub admin: bool,
}

impl Actor {
    fn ctx(&self) -> ActorContext {
        ActorContext {
            id: self.id.clone(),
            claims: self.claims.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct InvalidParam {
    pub name: String,
    pub code: String,
    pub reason: String,
}

fn ip(name: impl Into<String>, code: &str, reason: impl Into<String>) -> InvalidParam {
    InvalidParam {
        name: name.into(),
        code: code.into(),
        reason: reason.into(),
    }
}

#[derive(Debug, thiserror::Error)]
pub enum RegisterError {
    #[error("invalid request")]
    Invalid(String, Vec<InvalidParam>),
    #[error("forbidden")]
    Forbidden,
    #[error("not found")]
    NotFound,
    #[error("precondition failed")]
    Stale(Vec<InvalidParam>),
    #[error("conflict: {0}")]
    Conflict(String),
    #[error(transparent)]
    Storage(#[from] KvError),
}

fn invalid<T>(detail: &str, params: Vec<InvalidParam>) -> Result<T, RegisterError> {
    Err(RegisterError::Invalid(detail.into(), params))
}

/// The stored state of one subject (its projection).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubjectRecord {
    pub subject: String,
    #[serde(rename = "type")]
    pub type_name: String,
    pub state: Value,
    pub head: String,
    pub sequence: u64,
    pub deleted: bool,
    pub created: String,
    pub updated: String,
}

impl SubjectRecord {
    /// The representation returned to clients, optionally limited to some fields.
    pub fn representation(&self) -> Value {
        self.representation_with(None)
    }

    pub fn representation_with(&self, fields: Option<&[String]>) -> Value {
        let mut out = match (&self.state, fields) {
            (state, Some(f)) => pick_fields(state, f),
            (Value::Object(m), None) => Value::Object(m.clone()),
            _ => json!({}),
        };
        out["_meta"] = json!({
            "subject": self.subject,
            "type": self.type_name,
            "head": self.head,
            "sequence": self.sequence.to_string(),
            "created": self.created,
            "updated": self.updated,
        });
        if fields.is_some() {
            out["_meta"]["limited"] = json!(true);
        }
        out
    }
}

#[derive(Debug, Clone)]
pub struct StoredEvent {
    pub sequence: u64,
    pub subject: String,
    pub event: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct IdempotencyRecord {
    actor: String,
    body: String,
    response: Value,
}

pub struct SubmitOk {
    pub replayed: bool,
    pub body: Value,
}

#[derive(Debug, Default, Clone)]
pub struct EventFilter {
    pub type_prefix: Option<String>,
    pub subject: Option<String>,
}

/// Filters may also use the resource's own id, `subject = 'https://...'` (a reserved
/// field name, as in CloudEvents), and its times `_meta.created` and `_meta.updated`.
const META_SUBJECT: &str = "subject";
const META_FIELDS: [&str; 3] = [META_SUBJECT, "_meta.created", "_meta.updated"];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueryRequest {
    /// The type to query. May be left out with `mine`: then all types with a `mine` rule.
    #[serde(rename = "type", default)]
    pub type_name: String,
    /// Only what is about the caller, by the `mine` rule of the type.
    #[serde(default)]
    pub mine: bool,
    /// What is about this person (an actor id), by the `mine` rule of the type. Only
    /// for actors that the type's `about` rule allows; reading still needs `read`.
    #[serde(default)]
    pub about: Option<String>,
    #[serde(default)]
    pub filter: Option<Value>,
    #[serde(default)]
    pub fields: Option<Vec<String>>,
    #[serde(default)]
    pub page_size: Option<usize>,
    #[serde(default)]
    pub cursor: Option<String>,
    /// Related resources to put in each result, under `_included` (see docs/query.md).
    #[serde(default)]
    pub include: Option<Vec<Include>>,
    /// Order of the results; without it, the order of the subject ids.
    #[serde(default)]
    pub sort: Option<Vec<SortKey>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SortKey {
    pub field: String,
    /// `asc` (default) or `desc`.
    #[serde(default)]
    pub order: Option<String>,
}

/// At most this many matches are sorted; a query with more must filter further.
const MAX_SORT: usize = 5000;

/// One relation to include. Forward: `ref` is a reference field of the queried type,
/// the resources it points to come along. Backward: `type` and `via` name what points
/// at the result (`via` is a reference field of `type`), newest first, at most `limit`.
#[derive(Debug, Clone, Deserialize)]
pub struct Include {
    #[serde(rename = "ref", default)]
    pub reference: Option<String>,
    #[serde(rename = "type", default)]
    pub type_name: Option<String>,
    #[serde(default)]
    pub via: Option<String>,
    #[serde(default)]
    pub fields: Option<Vec<String>>,
    #[serde(default)]
    pub limit: Option<usize>,
    /// Key under `_included`; default the `ref`, or the `type`.
    #[serde(rename = "as", default)]
    pub name: Option<String>,
}

const MAX_INCLUDES: usize = 5;

/// `POST /zoeken`: words anywhere in what the caller may read.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SearchRequest {
    pub tekst: String,
    #[serde(default)]
    pub page_size: Option<usize>,
}

/// Resources a search looks at before it says it is not complete.
const MAX_SEARCH: usize = 5000;

// ---------- keys ----------

fn seq_key(seq: u64) -> String {
    format!("{seq:020}")
}
fn k_log(seq: u64) -> Vec<u8> {
    format!("log/{}", seq_key(seq)).into_bytes()
}
fn k_subjlog(subject: &str, seq: u64) -> Vec<u8> {
    format!("subjlog/{subject}\n{}", seq_key(seq)).into_bytes()
}
fn k_subjlog_prefix(subject: &str) -> Vec<u8> {
    format!("subjlog/{subject}\n").into_bytes()
}
fn k_state(subject: &str) -> Vec<u8> {
    format!("state/{subject}").into_bytes()
}
fn k_type_index(type_name: &str, subject: &str) -> Vec<u8> {
    format!("type/{type_name}\n{subject}").into_bytes()
}
fn k_type_prefix(type_name: &str) -> Vec<u8> {
    format!("type/{type_name}\n").into_bytes()
}
fn k_idx_value(type_name: &str, field: &str, value: &str) -> Vec<u8> {
    format!("idx/{type_name}\n{field}\n{value}\n").into_bytes()
}
fn k_idx_type(type_name: &str) -> Vec<u8> {
    format!("idx/{type_name}\n").into_bytes()
}
fn k_idx_def(type_name: &str) -> Vec<u8> {
    format!("idxdef/{type_name}").into_bytes()
}
/// Which resources refer to this file.
fn k_bijlage_prefix(url: &str) -> Vec<u8> {
    format!("bijlage/{url}\n").into_bytes()
}
/// Who uploaded this file.
fn k_bijlage_van(url: &str) -> Vec<u8> {
    format!("bijlage-van/{url}").into_bytes()
}
fn k_word(word: &str) -> Vec<u8> {
    format!("fts/{word}").into_bytes()
}
/// Raise this when the index entries of a resource change shape: every type is then
/// indexed again at the next start. When words themselves change, also clear `fts/`, or a
/// purge leaves old ones behind.
const INDEX_VERSION: u32 = 3;
/// How a value is written in an index key: strings as JSON (quoted, escaped), numbers as
/// f64 so `1` and `1.0` meet, booleans as is. Objects, lists and null are not indexed.
fn idx_val(v: &Value) -> Option<String> {
    match v {
        Value::String(_) => Some(v.to_string()),
        Value::Number(n) => n.as_f64().map(|f| f.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        _ => None,
    }
}
/// The index entries of a resource: one per indexed field and value (lists give one
/// entry per item), one per word for `search`, and one per file it refers to.
fn index_keys(t: &SubjectType, r: &SubjectRecord) -> BTreeSet<Vec<u8>> {
    let mut out = BTreeSet::new();
    if r.deleted {
        return out;
    }
    for f in &t.indexed {
        for v in cql2::lookup(&r.state, f) {
            if let Some(s) = idx_val(v) {
                let mut k = k_idx_value(&r.type_name, f, &s);
                k.extend_from_slice(r.subject.as_bytes());
                out.insert(k);
            }
        }
    }
    for w in tekst::word_set(&r.state) {
        let mut k = k_word(&w);
        k.push(b'\n');
        k.extend_from_slice(r.subject.as_bytes());
        out.insert(k);
    }
    for url in bijlage::verwijzingen(&r.state) {
        let mut k = k_bijlage_prefix(url);
        k.extend_from_slice(r.subject.as_bytes());
        out.insert(k);
    }
    out
}
fn k_idem(source: &str, id: &str) -> Vec<u8> {
    format!("idem/{source}\n{id}").into_bytes()
}
fn k_profile(id: &str) -> Vec<u8> {
    format!("profile/{id}").into_bytes()
}
const K_SEQ: &[u8] = b"meta/seq";
fn k_counter(key: &str) -> Vec<u8> {
    format!("counter/{key}").into_bytes()
}

#[derive(Default, Clone)]
struct Profiles {
    by_id: HashMap<String, Arc<Profile>>,
    type_owner: HashMap<String, String>,
    action_owner: HashMap<String, String>,
}

impl Profiles {
    fn subject_type<'a>(&self, name: &'a str) -> Option<(Arc<Profile>, &'a str)> {
        let pid = self.type_owner.get(name)?;
        let p = self.by_id.get(pid)?.clone();
        Some((p, name))
    }
    fn action(&self, name: &str) -> Option<Arc<Profile>> {
        let pid = self.action_owner.get(name)?;
        self.by_id.get(pid).cloned()
    }
}

pub struct Register {
    kv: Arc<dyn KvStore>,
    profiles: RwLock<Arc<Profiles>>,
    write_lock: Mutex<()>,
    tx: broadcast::Sender<Arc<StoredEvent>>,
}

fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn parse_json<T: for<'de> Deserialize<'de>>(bytes: &[u8]) -> Result<T, RegisterError> {
    serde_json::from_slice(bytes)
        .map_err(|e| RegisterError::Storage(KvError(format!("corrupt record: {e}"))))
}

/// Does this rule hold for this actor on a subject in this state?
fn rule_allows(rule: &Option<Expr>, state: &Value, actor: &Actor, refs: &dyn Refs) -> bool {
    rule.as_ref()
        .map(|r| r.eval_with(state, &actor.ctx(), refs))
        .unwrap_or(false)
}

/// May this actor ask what is about someone else in this type (`about` rule)?
fn about_allowed(t: &SubjectType, actor: &Actor) -> bool {
    actor.admin || rule_allows(&t.rules.about, &json!({}), actor, &cql2::NoRefs)
}

/// The person a query with `about` is about, as an actor without claims.
fn about_actor(id: &str) -> Actor {
    Actor {
        id: id.to_string(),
        claims: json!({}),
        admin: false,
    }
}

fn readable_by(t: &SubjectType, record: &SubjectRecord, actor: &Actor, refs: &dyn Refs) -> bool {
    if actor.admin {
        return true;
    }
    if record.deleted {
        return false;
    }
    let s = &record.state;
    rule_allows(&t.rules.read, s, actor, refs) || rule_allows(&t.rules.write, s, actor, refs)
}

/// The fields this actor may see of this subject, or `None` for all fields.
fn visible_fields<'a>(
    t: &'a SubjectType,
    state: &Value,
    actor: &Actor,
    refs: &dyn Refs,
) -> Option<&'a [String]> {
    if actor.admin {
        return None;
    }
    let ctx = actor.ctx();
    t.fields
        .iter()
        .find(|f| f.when.eval_with(state, &ctx, refs))
        .map(|f| f.show.as_slice())
}

/// References as profile rules see them: every live subject, including the ones
/// written earlier in the same request.
struct RuleRefs<'a> {
    reg: &'a Register,
    overlay: Option<&'a HashMap<String, Option<SubjectRecord>>>,
    cache: RefCell<HashMap<String, Option<Value>>>,
    access: RefCell<HashMap<(String, String), Access>>,
    /// How many `readable()` rules deep we are.
    depth: Cell<usize>,
}

/// A `readable()` rule may lead to a type that has one too (a bericht under a besluit
/// under a zaak). Deeper than this, or in a circle, nobody reads it.
const MAX_READABLE: usize = 4;

impl RuleRefs<'_> {
    fn record(&self, subject: &str) -> Option<SubjectRecord> {
        match self.overlay.and_then(|o| o.get(subject)) {
            Some(r) => r.clone(),
            None => self.reg.load_record(subject).ok().flatten(),
        }
        .filter(|r| !r.deleted)
    }
}

impl Refs for RuleRefs<'_> {
    fn access(&self, subject: &str, actor: &ActorContext) -> Access {
        let depth = self.depth.get();
        if depth >= MAX_READABLE {
            return Access::None;
        }
        let key = (
            subject.to_string(),
            format!("{} {}", actor.id, actor.claims),
        );
        if let Some(a) = self.access.borrow().get(&key) {
            return *a;
        }
        let who = Actor {
            id: actor.id.clone(),
            claims: actor.claims.clone(),
            admin: false,
        };
        self.depth.set(depth + 1);
        let found = self.record(subject).and_then(|r| {
            let ps = self.reg.profiles();
            let (p, name) = ps.subject_type(&r.type_name)?;
            let t = &p.types[name];
            if !readable_by(t, &r, &who, self) {
                return None;
            }
            Some(match visible_fields(t, &r.state, &who, self) {
                Some(_) => Access::Limited,
                None => Access::Full,
            })
        });
        self.depth.set(depth);
        let a = found.unwrap_or(Access::None);
        // Deeper answers may have been cut off by the limit.
        if depth == 0 {
            self.access.borrow_mut().insert(key, a);
        }
        a
    }

    fn get(&self, subject: &str) -> Option<Value> {
        if let Some(r) = self.overlay.and_then(|o| o.get(subject)) {
            return r.as_ref().filter(|r| !r.deleted).map(|r| r.state.clone());
        }
        if let Some(v) = self.cache.borrow().get(subject) {
            return v.clone();
        }
        let v = self
            .reg
            .load_record(subject)
            .ok()
            .flatten()
            .filter(|r| !r.deleted)
            .map(|r| r.state);
        self.cache.borrow_mut().insert(subject.into(), v.clone());
        v
    }
}

/// References as a client filter sees them: only subjects this actor may read, and of
/// those only the fields it may see. A filter cannot reach further than a GET could.
struct ReaderRefs<'a> {
    reg: &'a Register,
    actor: &'a Actor,
    cache: RefCell<HashMap<String, Option<Value>>>,
}

impl Refs for ReaderRefs<'_> {
    fn get(&self, subject: &str) -> Option<Value> {
        if let Some(v) = self.cache.borrow().get(subject) {
            return v.clone();
        }
        let v = self.reg.load_record(subject).ok().flatten().and_then(|r| {
            let ps = self.reg.profiles();
            let (p, name) = ps.subject_type(&r.type_name)?;
            let t = &p.types[name];
            let rules = self.reg.rule_refs(None);
            if !readable_by(t, &r, self.actor, &rules) {
                return None;
            }
            Some(match visible_fields(t, &r.state, self.actor, &rules) {
                Some(show) => pick_fields(&r.state, show),
                None => r.state,
            })
        });
        self.cache.borrow_mut().insert(subject.into(), v.clone());
        v
    }
}

fn pick_fields(state: &Value, fields: &[String]) -> Value {
    let mut out = json!({});
    for f in fields {
        let mut src = state;
        let mut ok = true;
        for part in f.split('.') {
            match src.get(part) {
                Some(v) => src = v,
                None => {
                    ok = false;
                    break;
                }
            }
        }
        if ok {
            let mut dst = &mut out;
            let parts: Vec<&str> = f.split('.').collect();
            for (i, part) in parts.iter().enumerate() {
                if i == parts.len() - 1 {
                    dst[*part] = src.clone();
                } else {
                    if !dst.get(*part).map(|v| v.is_object()).unwrap_or(false) {
                        dst[*part] = json!({});
                    }
                    dst = dst.get_mut(*part).unwrap();
                }
            }
        }
    }
    out
}

/// One change inside a submitted request, before it is stored.
struct Change {
    subject: String,
    event: Value,
    record: SubjectRecord,
    new_subject: bool,
}

impl Register {
    pub fn open(kv: Arc<dyn KvStore>) -> Result<Self, RegisterError> {
        let (tx, _) = broadcast::channel(1024);
        let reg = Register {
            kv,
            profiles: RwLock::default(),
            write_lock: Mutex::new(()),
            tx,
        };
        let stored = reg
            .kv
            .range(b"profile/", &prefix_end(b"profile/"), usize::MAX)?;
        for (k, v) in stored {
            let raw: Value = parse_json(&v)?;
            // A stored profile in an older form (ADR-0008) is skipped, not fatal: put
            // it again in the new form.
            match Profile::compile(raw) {
                Ok(p) => reg.install(p),
                Err(e) => eprintln!(
                    "openevents: skipping stored profile {}: {e}",
                    String::from_utf8_lossy(&k)
                ),
            }
        }
        reg.ensure_indexes()?;
        Ok(reg)
    }

    /// Build the index of each type whose indexed fields changed (or that has none yet).
    /// A write during the rebuild can leave an extra entry, never a missing one; an
    /// extra entry only makes a query check one resource more.
    fn ensure_indexes(&self) -> Result<(), RegisterError> {
        let defs: Vec<(String, Arc<Profile>)> = {
            let ps = self.profiles();
            ps.by_id
                .values()
                .flat_map(|p| p.types.keys().map(move |n| (n.clone(), p.clone())))
                .collect()
        };
        for (name, p) in defs {
            let t = &p.types[&name];
            let want = serde_json::to_vec(&json!([INDEX_VERSION, t.indexed])).unwrap();
            if self.kv.get(&k_idx_def(&name))?.as_deref() == Some(&want[..]) {
                continue;
            }
            let prefix = k_idx_type(&name);
            loop {
                let rows = self.kv.range(&prefix, &prefix_end(&prefix), 1000)?;
                if rows.is_empty() {
                    break;
                }
                self.kv
                    .apply_batch(rows.into_iter().map(|(k, _)| Op::Delete(k)).collect())?;
            }
            let tp = k_type_prefix(&name);
            let mut start = tp.clone();
            loop {
                let rows = self.kv.range(&start, &prefix_end(&tp), 1000)?;
                let Some((last, _)) = rows.last() else { break };
                start = last.clone();
                start.push(0);
                let mut ops = Vec::new();
                for (k, _) in &rows {
                    let subject = String::from_utf8_lossy(&k[tp.len()..]).to_string();
                    if let Some(r) = self.load_record(&subject)? {
                        ops.extend(index_keys(t, &r).into_iter().map(|k| Op::Put(k, vec![])));
                    }
                }
                self.kv.apply_batch(ops)?;
            }
            self.kv.apply_batch(vec![Op::Put(k_idx_def(&name), want)])?;
        }
        Ok(())
    }

    /// The resources that may match `e`, from the indexes, or `None` when the
    /// expression cannot use them and the type has to be scanned. Over-approximates:
    /// every candidate is still checked against the filter and the rules.
    fn plan(
        &self,
        t: &SubjectType,
        e: &Expr,
        ctx: &cql2::ActorContext,
    ) -> Result<Option<BTreeSet<String>>, RegisterError> {
        use cql2::{CmpOp, Operand};
        let values = |o: &Operand| -> Option<Vec<Value>> {
            match o {
                Operand::Literal(Value::Array(a)) => Some(a.clone()),
                Operand::Literal(v) => Some(vec![v.clone()]),
                Operand::Actor(None) => Some(vec![Value::String(ctx.id.clone())]),
                Operand::Actor(Some(c)) => {
                    Some(cql2::lookup(&ctx.claims, c).into_iter().cloned().collect())
                }
                Operand::Property(_) => None,
            }
        };
        let in_index =
            |ty: &str, field: &str, vals: &[Value]| -> Result<BTreeSet<String>, RegisterError> {
                let mut out = BTreeSet::new();
                for v in vals {
                    let Some(s) = idx_val(v) else { continue };
                    let prefix = k_idx_value(ty, field, &s);
                    for (k, _) in self.kv.range(&prefix, &prefix_end(&prefix), usize::MAX)? {
                        out.insert(String::from_utf8_lossy(&k[prefix.len()..]).to_string());
                    }
                }
                Ok(out)
            };
        let lookup =
            |field: &str, vals: Vec<Value>| -> Result<Option<BTreeSet<String>>, RegisterError> {
                if field == META_SUBJECT {
                    // The subject ids themselves; the scan still checks type and rules.
                    return Ok(Some(
                        vals.iter()
                            .filter_map(|v| v.as_str().map(String::from))
                            .collect(),
                    ));
                }
                if t.indexed.iter().any(|f| f == field) {
                    return Ok(Some(in_index(&t.name, field, &vals)?));
                }
                // A path through a reference (`gesprek.team`): first the resources of any
                // type with that field in its index, then what refers to them.
                let Some((r, rest)) = field.split_once('.') else {
                    return Ok(None);
                };
                if !t.references.iter().any(|x| x == r) || !t.indexed.iter().any(|f| f == r) {
                    return Ok(None);
                }
                let targets: Vec<String> = {
                    let ps = self.profiles();
                    ps.by_id
                        .values()
                        .flat_map(|p| p.types.values())
                        .filter(|x| x.indexed.iter().any(|f| f == rest))
                        .map(|x| x.name.clone())
                        .collect()
                };
                if targets.is_empty() {
                    return Ok(None);
                }
                let mut ids = Vec::new();
                for ty in targets {
                    ids.extend(in_index(&ty, rest, &vals)?.into_iter().map(Value::String));
                }
                Ok(Some(in_index(&t.name, r, &ids)?))
            };
        match e {
            Expr::And(xs) => {
                let mut acc: Option<BTreeSet<String>> = None;
                for x in xs {
                    if let Some(s) = self.plan(t, x, ctx)? {
                        acc = Some(match acc {
                            Some(a) => a.intersection(&s).cloned().collect(),
                            None => s,
                        });
                    }
                }
                Ok(acc)
            }
            Expr::Or(xs) => {
                let mut all = BTreeSet::new();
                for x in xs {
                    match self.plan(t, x, ctx)? {
                        Some(s) => all.extend(s),
                        None => return Ok(None),
                    }
                }
                Ok(Some(all))
            }
            Expr::Cmp(CmpOp::Eq, Operand::Property(p), o)
            | Expr::Cmp(CmpOp::Eq, o, Operand::Property(p)) => match values(o) {
                Some(v) => lookup(p, v),
                None => Ok(None),
            },
            Expr::In(Operand::Property(p), list) => {
                let mut vals = Vec::new();
                for o in list {
                    match values(o) {
                        Some(v) => vals.extend(v),
                        None => return Ok(None),
                    }
                }
                lookup(p, vals)
            }
            Expr::Bool(false) => Ok(Some(BTreeSet::new())),
            _ => Ok(None),
        }
    }

    fn rule_refs<'a>(
        &'a self,
        overlay: Option<&'a HashMap<String, Option<SubjectRecord>>>,
    ) -> RuleRefs<'a> {
        RuleRefs {
            reg: self,
            overlay,
            cache: RefCell::default(),
            access: RefCell::default(),
            depth: Cell::new(0),
        }
    }

    pub fn subscribe(&self) -> broadcast::Receiver<Arc<StoredEvent>> {
        self.tx.subscribe()
    }

    /// Open receivers of the live stream (SSE clients).
    pub fn stream_clients(&self) -> usize {
        self.tx.receiver_count()
    }

    /// The last event in the log.
    pub fn last_event(&self) -> Result<Option<Value>, RegisterError> {
        match self.kv.last_in_range(b"log/", &prefix_end(b"log/"))? {
            Some((_, v)) => Ok(Some(parse_json(&v)?)),
            None => Ok(None),
        }
    }

    pub fn head(&self) -> Result<u64, RegisterError> {
        Ok(match self.kv.get(K_SEQ)? {
            Some(b) => String::from_utf8_lossy(&b).parse().unwrap_or(0),
            None => 0,
        })
    }

    // ---------- profiles ----------

    /// The profiles as they are now. A snapshot, not a lock: a rule that reads another
    /// type looks here again while the caller still uses its own.
    fn profiles(&self) -> Arc<Profiles> {
        self.profiles.read().unwrap().clone()
    }

    fn install(&self, p: Profile) {
        let mut guard = self.profiles.write().unwrap();
        let ps = Arc::make_mut(&mut guard);
        if let Some(old) = ps.by_id.remove(&p.id) {
            for t in old.types.keys() {
                ps.type_owner.remove(t);
            }
            for e in old.actions.keys() {
                ps.action_owner.remove(e);
            }
        }
        for t in p.types.keys() {
            ps.type_owner.insert(t.clone(), p.id.clone());
        }
        for e in p.actions.keys() {
            ps.action_owner.insert(e.clone(), p.id.clone());
        }
        ps.by_id.insert(p.id.clone(), Arc::new(p));
    }

    pub fn put_profile(&self, actor: &Actor, id: &str, raw: Value) -> Result<Value, RegisterError> {
        if !actor.admin {
            return Err(RegisterError::Forbidden);
        }
        let p = Profile::compile(raw.clone())
            .map_err(|e| RegisterError::Invalid(e.to_string(), vec![]))?;
        if p.id != id {
            return invalid(
                "The id in the body must match the id in the path.",
                vec![ip("/id", "mismatch", "id differs from path")],
            );
        }
        {
            let ps = self.profiles();
            for t in p.types.keys() {
                if let Some(owner) = ps.type_owner.get(t) {
                    if owner != id {
                        return invalid(
                            "Type is owned by another profile.",
                            vec![ip(
                                format!("/types/{t}"),
                                "taken",
                                format!("owned by {owner}"),
                            )],
                        );
                    }
                }
            }
            for e in p.actions.keys() {
                if let Some(owner) = ps.action_owner.get(e) {
                    if owner != id {
                        return invalid(
                            "Action is owned by another profile.",
                            vec![ip(
                                format!("/actions/{e}"),
                                "taken",
                                format!("owned by {owner}"),
                            )],
                        );
                    }
                }
            }
        }
        self.kv.apply_batch(vec![Op::Put(
            k_profile(id),
            serde_json::to_vec(&raw).unwrap(),
        )])?;
        self.install(p);
        self.ensure_indexes()?;
        Ok(raw)
    }

    pub fn get_profile(&self, id: &str) -> Option<Value> {
        self.profiles
            .read()
            .unwrap()
            .by_id
            .get(id)
            .map(|p| p.raw.clone())
    }

    /// The profile that owns this type.
    pub fn profile_of_type(&self, type_name: &str) -> Option<String> {
        let ps = self.profiles();
        ps.subject_type(type_name).map(|(p, _)| p.id.clone())
    }

    /// Is this action (event type) registered in one of the profiles?
    pub fn knows_action(&self, name: &str) -> bool {
        self.profiles().action(name).is_some()
    }

    pub fn list_profiles(&self) -> Vec<Value> {
        let ps = self.profiles();
        let mut list: Vec<_> = ps
            .by_id
            .values()
            .map(|p| json!({ "id": p.id, "version": p.version, "types": p.types.keys().collect::<Vec<_>>(), "actions": p.actions.keys().collect::<Vec<_>>(),
                "titles": p.actions.iter().filter_map(|(n, a)| a.title.as_ref().map(|t| (n.clone(), json!(t)))).collect::<serde_json::Map<_, _>>(),
                "standalone": p.types.iter().filter(|(_, t)| !t.part_of).map(|(n, _)| n).collect::<Vec<_>>() }))
            .collect();
        list.sort_by(|a, b| a["id"].as_str().cmp(&b["id"].as_str()));
        list
    }

    // ---------- reads ----------

    pub fn load_record(&self, subject: &str) -> Result<Option<SubjectRecord>, RegisterError> {
        match self.kv.get(&k_state(subject))? {
            Some(b) => Ok(Some(parse_json(&b)?)),
            None => Ok(None),
        }
    }

    fn readable(&self, record: &SubjectRecord, actor: &Actor) -> bool {
        let ps = self.profiles();
        match ps.subject_type(&record.type_name) {
            Some((p, name)) => readable_by(&p.types[name], record, actor, &self.rule_refs(None)),
            None => actor.admin,
        }
    }

    /// Whether this actor may currently read events of this subject.
    pub fn may_read_subject(&self, subject: &str, actor: &Actor) -> Result<bool, RegisterError> {
        Ok(match self.load_record(subject)? {
            Some(r) => self.readable(&r, actor),
            None => actor.admin,
        })
    }

    /// The projection of one subject. Unknown and unreadable look the same (404).
    pub fn get_subject(&self, actor: &Actor, subject: &str) -> Result<Value, RegisterError> {
        let Some(r) = self.load_record(subject)? else {
            return Err(RegisterError::NotFound);
        };
        let ps = self.profiles();
        let refs = self.rule_refs(None);
        match ps.subject_type(&r.type_name) {
            Some((p, name)) if readable_by(&p.types[name], &r, actor, &refs) => {
                Ok(r.representation_with(visible_fields(&p.types[name], &r.state, actor, &refs)))
            }
            None if actor.admin => Ok(r.representation()),
            _ => Err(RegisterError::NotFound),
        }
    }

    /// Remember who uploaded a file (`/bijlagen/{id}` or `/bestanden/{id}`).
    pub fn bijlage_van(&self, url: &str, actor: &Actor) -> Result<(), RegisterError> {
        self.kv.apply_batch(vec![Op::Put(
            k_bijlage_van(url),
            actor.id.clone().into_bytes(),
        )])?;
        Ok(())
    }

    fn bijlage_eigenaar(&self, url: &str) -> Result<Option<String>, RegisterError> {
        Ok(self
            .kv
            .get(&k_bijlage_van(url))?
            .map(|b| String::from_utf8_lossy(&b).to_string()))
    }

    /// The resources that refer to this file. For the register itself, not for a reader.
    fn bijlage_bij(&self, url: &str) -> Result<Vec<String>, RegisterError> {
        let prefix = k_bijlage_prefix(url);
        Ok(self
            .kv
            .range(&prefix, &prefix_end(&prefix), usize::MAX)?
            .into_iter()
            .map(|(k, _)| String::from_utf8_lossy(&k[prefix.len()..]).to_string())
            .collect())
    }

    /// Whether this actor may open a file: who sees a resource, in a field that is visible
    /// to them, that refers to it. As long as nothing refers to it, only who uploaded it.
    pub fn may_read_bijlage(&self, url: &str, actor: &Actor) -> Result<bool, RegisterError> {
        if actor.admin {
            return Ok(true);
        }
        let bij = self.bijlage_bij(url)?;
        if bij.is_empty() {
            return Ok(self.bijlage_eigenaar(url)?.as_deref() == Some(actor.id.as_str()));
        }
        for subject in bij {
            match self.get_subject(actor, &subject) {
                Ok(v) if bijlage::verwijzingen(&v).contains(&url) => return Ok(true),
                Ok(_) | Err(RegisterError::NotFound) => {}
                Err(e) => return Err(e),
            }
        }
        Ok(false)
    }

    /// Whoever puts a file in a resource gives it to the readers of that resource, so only
    /// who uploaded it (also through the same kanaal) or may open it can do that.
    /// Otherwise knowing a url would be enough: put it in a zaak of your own.
    pub fn check_bijlagen(&self, actor: &Actor, data: &Value) -> Result<(), RegisterError> {
        if actor.admin {
            return Ok(());
        }
        for url in bijlage::genoemd(data) {
            let mag = match self.bijlage_eigenaar(&url)? {
                Some(van) => {
                    van == actor.id || actor.claims["kanaal"].as_str() == Some(van.as_str())
                }
                // Not a file of this server.
                None => self.bijlage_bij(&url)?.is_empty(),
            };
            if !mag && !self.may_read_bijlage(&url, actor)? {
                return invalid(
                    "Een bijlage bij deze handeling is niet van u.",
                    vec![ip(
                        "/data",
                        "bijlage",
                        format!("{url} is er niet, of u mag het bestand niet lezen"),
                    )],
                );
            }
        }
        Ok(())
    }

    fn read_event(&self, seq: u64) -> Result<Option<Value>, RegisterError> {
        match self.kv.get(&k_log(seq))? {
            Some(b) => Ok(Some(parse_json(&b)?)),
            None => Ok(None),
        }
    }

    /// The timeline of one subject, after a sequence number.
    pub fn timeline(
        &self,
        actor: &Actor,
        subject: &str,
        after: u64,
        limit: usize,
    ) -> Result<Vec<Value>, RegisterError> {
        if !self.may_read_subject(subject, actor)? {
            return Err(RegisterError::NotFound);
        }
        let prefix = k_subjlog_prefix(subject);
        let mut start = prefix.clone();
        start.extend_from_slice(seq_key(after + 1).as_bytes());
        let rows = self
            .kv
            .range(&start, &prefix_end(&prefix), limit.min(MAX_PAGE))?;
        let mut out = Vec::new();
        let mut cache = HashMap::new();
        for (k, _) in rows {
            let seq: u64 = String::from_utf8_lossy(&k[prefix.len()..])
                .parse()
                .unwrap_or(0);
            if let Some(e) = self.read_event(seq)? {
                if let Some(e) = self.present_event(&e, actor, &mut cache)? {
                    out.push(e);
                }
            }
        }
        Ok(out)
    }

    /// What refers to this subject (one level), as this actor may see it: resources
    /// whose reference field (`references` in the profile) holds the subject's id. A
    /// reference the actor may not filter on is skipped, so this never shows more than
    /// a query could.
    pub fn related(&self, actor: &Actor, subject: &str) -> Result<Vec<Value>, RegisterError> {
        if !self.may_read_subject(subject, actor)? {
            return Err(RegisterError::NotFound);
        }
        let mut refs: Vec<(String, String)> = {
            let ps = self.profiles();
            ps.by_id
                .values()
                .flat_map(|p| {
                    p.types.iter().flat_map(|(name, t)| {
                        t.references.iter().map(move |r| (name.clone(), r.clone()))
                    })
                })
                .collect()
        };
        refs.sort();
        let mut out = Vec::new();
        for (type_name, field) in refs {
            let req = QueryRequest {
                type_name,
                filter: Some(json!({ "op": "=", "args": [ { "property": field }, subject ] })),
                fields: None,
                page_size: Some(MAX_PAGE),
                cursor: None,
                mine: false,
                about: None,
                include: None,
                sort: None,
            };
            if let Ok(v) = self.query(actor, &req) {
                if let Some(list) = v["results"].as_array() {
                    out.extend(list.iter().cloned());
                }
            }
        }
        Ok(out)
    }

    /// The audit trail of a subject: its own events and those of everything that
    /// refers to it, two levels deep (a zaak, its gesprekken, their bijdragen), in log
    /// order. Read rules and field rules apply to every event, as on the stream.
    pub fn audit(&self, actor: &Actor, subject: &str) -> Result<Value, RegisterError> {
        if !self.may_read_subject(subject, actor)? {
            return Err(RegisterError::NotFound);
        }
        let mut subjects = vec![subject.to_string()];
        let mut frontier = vec![subject.to_string()];
        for _ in 0..2 {
            let mut next = Vec::new();
            for s in &frontier {
                for r in self.related(actor, s)? {
                    if let Some(id) = r["_meta"]["subject"].as_str() {
                        if !subjects.iter().any(|x| x == id) && subjects.len() < 200 {
                            subjects.push(id.to_string());
                            next.push(id.to_string());
                        }
                    }
                }
            }
            frontier = next;
        }
        let mut events = Vec::new();
        for s in &subjects {
            if let Ok(list) = self.timeline(actor, s, 0, MAX_PAGE) {
                events.extend(list);
            }
        }
        let seq = |e: &Value| {
            e["sequence"]
                .as_str()
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or(0)
        };
        events.sort_by_key(seq);
        Ok(json!({ "subjects": subjects, "events": events }))
    }

    /// Events after a sequence number that this actor may read, plus the last sequence
    /// number scanned (the next cursor).
    pub fn list_events(
        &self,
        actor: &Actor,
        after: u64,
        limit: usize,
        filter: &EventFilter,
    ) -> Result<(Vec<Value>, u64), RegisterError> {
        let limit = limit.clamp(1, MAX_PAGE);
        let mut out = Vec::new();
        let mut cursor = after;
        let mut cache: HashMap<String, (Visibility, bool)> = HashMap::new();
        let end = prefix_end(b"log/");
        loop {
            let rows = self.kv.range(&k_log(cursor + 1), &end, 500)?;
            if rows.is_empty() {
                break;
            }
            for (k, v) in rows {
                let seq: u64 = String::from_utf8_lossy(&k[4..]).parse().unwrap_or(0);
                cursor = seq;
                let event: Value = parse_json(&v)?;
                if !self.event_matches(&event, filter) {
                    continue;
                }
                if let Some(event) = self.present_event(&event, actor, &mut cache)? {
                    out.push(event);
                    if out.len() >= limit {
                        return Ok((out, cursor));
                    }
                }
            }
        }
        Ok((out, cursor))
    }

    pub fn event_matches(&self, event: &Value, filter: &EventFilter) -> bool {
        if let Some(t) = &filter.type_prefix {
            if !event["type"].as_str().unwrap_or("").starts_with(t.as_str()) {
                return false;
            }
        }
        if let Some(s) = &filter.subject {
            if event["subject"].as_str() != Some(s.as_str()) {
                return false;
            }
        }
        true
    }

    /// The event as this actor may see it: `None` when the subject is not readable,
    /// without `data` when a field rule limits what the actor sees of the subject.
    pub fn present_event(
        &self,
        event: &Value,
        actor: &Actor,
        cache: &mut HashMap<String, (Visibility, bool)>,
    ) -> Result<Option<Value>, RegisterError> {
        let subject = event["subject"].as_str().unwrap_or("").to_string();
        let (vis, mine) = match cache.get(&subject) {
            Some(v) => *v,
            None => {
                let v = self.subject_visibility(&subject, actor)?;
                cache.insert(subject, v);
                v
            }
        };
        let mut e = match vis {
            Visibility::Hidden => return Ok(None),
            Visibility::Full => event.clone(),
            Visibility::Limited => {
                let mut e = event.clone();
                if let Some(o) = e.as_object_mut() {
                    o.remove("data");
                    o.insert("dataHidden".into(), json!(true));
                }
                e
            }
        };
        // CloudEvents extension: the subject is about this actor (the `mine` rule).
        if mine {
            e["mine"] = json!(true);
        }
        Ok(Some(e))
    }

    fn subject_visibility(
        &self,
        subject: &str,
        actor: &Actor,
    ) -> Result<(Visibility, bool), RegisterError> {
        let Some(r) = self.load_record(subject)? else {
            return Ok(if actor.admin {
                (Visibility::Full, false)
            } else {
                (Visibility::Hidden, false)
            });
        };
        let ps = self.profiles();
        Ok(match ps.subject_type(&r.type_name) {
            Some((p, name)) => {
                let t = &p.types[name];
                let refs = self.rule_refs(None);
                if !readable_by(t, &r, actor, &refs) {
                    (Visibility::Hidden, false)
                } else {
                    let mine = !r.deleted && rule_allows(&t.rules.mine, &r.state, actor, &refs);
                    if visible_fields(t, &r.state, actor, &refs).is_some() {
                        (Visibility::Limited, mine)
                    } else {
                        (Visibility::Full, mine)
                    }
                }
            }
            None if actor.admin => (Visibility::Full, false),
            None => (Visibility::Hidden, false),
        })
    }

    /// `POST /query`: subjects of one type that match the filter AND the read rule.
    /// First version: scans the type index; no field indexes yet.
    pub fn query(&self, actor: &Actor, req: &QueryRequest) -> Result<Value, RegisterError> {
        if req.type_name.is_empty() {
            if !req.mine && req.about.is_none() {
                return invalid(
                    "Missing type.",
                    vec![ip(
                        "/type",
                        "required",
                        "give a type, or mine: true for all types",
                    )],
                );
            }
            return self.query_mine(actor, req);
        }
        self.query_type(actor, req)
    }

    /// `POST /query` with `mine` and no type: what is about the caller, over all types
    /// with a `mine` rule. The cursor is `{type} {subject}`.
    fn query_mine(&self, actor: &Actor, req: &QueryRequest) -> Result<Value, RegisterError> {
        if req.include.as_ref().is_some_and(|l| !l.is_empty())
            || req.sort.as_ref().is_some_and(|l| !l.is_empty())
        {
            return invalid(
                "include and sort need a type.",
                vec![ip(
                    "/include",
                    "needs-type",
                    "give a type, or leave include out",
                )],
            );
        }
        let feed_cursor = self.head()?;
        let mut types: Vec<String> = {
            let ps = self.profiles();
            ps.by_id
                .values()
                .flat_map(|p| {
                    p.types
                        .iter()
                        .filter(|(_, t)| t.rules.mine.is_some())
                        .filter(|(_, t)| req.about.is_none() || about_allowed(t, actor))
                        .map(|(n, _)| n.clone())
                        .collect::<Vec<_>>()
                })
                .collect()
        };
        types.sort();
        if req.about.is_some() && types.is_empty() {
            return Err(RegisterError::Forbidden);
        }
        let page = req.page_size.unwrap_or(20).clamp(1, MAX_PAGE);
        let (from_type, mut cursor) = match req.cursor.as_deref().and_then(|c| c.split_once(' ')) {
            Some((t, s)) => (t.to_string(), Some(s.to_string())),
            None => (String::new(), None),
        };
        let mut results: Vec<Value> = Vec::new();
        for t in types.into_iter().filter(|t| *t >= from_type) {
            if t != from_type {
                cursor = None;
            }
            let sub = QueryRequest {
                type_name: t.clone(),
                mine: req.about.is_none(),
                about: req.about.clone(),
                filter: req.filter.clone(),
                fields: req.fields.clone(),
                page_size: Some(page - results.len()),
                cursor: cursor.take(),
                include: None,
                sort: None,
            };
            let v = self.query_type(actor, &sub)?;
            if let Some(list) = v["results"].as_array() {
                results.extend(list.iter().cloned());
            }
            if let Some(next) = v["next"].as_str() {
                return Ok(
                    json!({ "results": results, "next": format!("{t} {next}"), "feedCursor": feed_cursor.to_string() }),
                );
            }
            if results.len() == page {
                // Full exactly at the end of a type: continue after its last subject.
                let next = format!("{t} {}", subject_cursor(&results));
                return Ok(
                    json!({ "results": results, "next": next, "feedCursor": feed_cursor.to_string() }),
                );
            }
        }
        Ok(json!({ "results": results, "next": null, "feedCursor": feed_cursor.to_string() }))
    }

    /// Full-text search over every type. Each word must be the start of a word in the same
    /// resource. The index only gives candidates: a hit counts on the fields the caller may
    /// see, so a search cannot probe what a GET would hide. `zaak` is the resource it is
    /// part of, when the caller may read that one too.
    pub fn search(&self, actor: &Actor, req: &SearchRequest) -> Result<Value, RegisterError> {
        let query: Vec<String> = tekst::words(&req.tekst).take(10).collect();
        let longest = query.iter().max_by_key(|w| w.chars().count());
        let Some(longest) = longest.filter(|w| w.chars().count() > 1) else {
            return invalid(
                "Nothing to search for.",
                vec![ip(
                    "/tekst",
                    "too-short",
                    "give a word of two characters or more",
                )],
            );
        };
        let prefix = k_word(longest);
        let end = prefix_end(&prefix);
        let mut start = prefix;
        let mut subjects = BTreeSet::new();
        let mut complete = true;
        'index: loop {
            let rows = self.kv.range(&start, &end, 1000)?;
            let Some((last, _)) = rows.last() else { break };
            start = last.clone();
            start.push(0);
            for (k, _) in &rows {
                let key = String::from_utf8_lossy(k);
                let Some((_, subject)) = key.split_once('\n') else {
                    continue;
                };
                if subjects.len() == MAX_SEARCH && !subjects.contains(subject) {
                    complete = false;
                    break 'index;
                }
                subjects.insert(subject.to_string());
            }
        }
        let ps = self.profiles();
        let rules = self.rule_refs(None);
        // A record this actor may read, as it may be seen.
        let visible =
            |subject: &str| -> Result<Option<(SubjectRecord, Value, bool)>, RegisterError> {
                let Some(r) = self.load_record(subject)?.filter(|r| !r.deleted) else {
                    return Ok(None);
                };
                let Some((p, name)) = ps.subject_type(&r.type_name) else {
                    return Ok(None);
                };
                let t = &p.types[name];
                if !readable_by(t, &r, actor, &rules) {
                    return Ok(None);
                }
                let state = match visible_fields(t, &r.state, actor, &rules) {
                    Some(show) => pick_fields(&r.state, show),
                    None => r.state.clone(),
                };
                // A bericht may go without a zaak; when it has one, it belongs there.
                let part_of = t.part_of || t.references.iter().any(|f| f == "zaak");
                Ok(Some((r, state, part_of)))
            };
        let mut hits = Vec::new();
        for subject in &subjects {
            let Some((r, state, mut part)) = visible(subject)? else {
                continue;
            };
            if !tekst::has_all(&tekst::word_set(&state), &query) {
                continue;
            }
            // Up to the resource this belongs to: a bijdrage in a gesprek in a zaak.
            let mut top = (r.clone(), state.clone());
            for _ in 0..3 {
                if !part {
                    break;
                }
                let parent = {
                    let (p, name) = ps.subject_type(&top.0.type_name).expect("seen above");
                    let refs = &p.types[name].references;
                    refs.iter()
                        .filter(|f| *f == "zaak")
                        .chain(refs.iter())
                        .find_map(|f| top.1.get(f).and_then(Value::as_str).map(String::from))
                };
                match parent.map(|s| visible(&s)).transpose()?.flatten() {
                    Some((r, s, p)) => {
                        top = (r, s);
                        part = p;
                    }
                    None => break,
                }
            }
            let (field, text) = tekst::fragment(&state, &query, 60).unwrap_or_default();
            let updated = r.representation_with(Some(&[]))["_meta"]["updated"].clone();
            hits.push(
                json!({ "subject": subject, "type": r.type_name, "zaak": top.0.subject,
                "zaaktype": top.0.type_name, "veld": field, "fragment": text, "updated": updated }),
            );
        }
        hits.sort_by(|a, b| b["updated"].as_str().cmp(&a["updated"].as_str()));
        let page = req.page_size.unwrap_or(50).clamp(1, MAX_PAGE);
        if hits.len() > page {
            complete = false;
            hits.truncate(page);
        }
        Ok(json!({ "results": hits, "volledig": complete }))
    }

    fn query_type(&self, actor: &Actor, req: &QueryRequest) -> Result<Value, RegisterError> {
        let feed_cursor = self.head()?;
        let (profile, type_name) = {
            let ps = self.profiles();
            match ps.subject_type(&req.type_name) {
                Some((p, n)) => (p, n.to_string()),
                None => {
                    return invalid(
                        "Unknown type.",
                        vec![ip(
                            "/type",
                            "unknown",
                            format!("{} is not a registered type", req.type_name),
                        )],
                    )
                }
            }
        };
        let t = &profile.types[&type_name];
        let filter = match &req.filter {
            None | Some(Value::Null) => None,
            Some(Value::String(t)) if t.trim().is_empty() => None,
            Some(f) => {
                let e = cql2::parse_any(f).map_err(|e| {
                    RegisterError::Invalid(
                        "Invalid filter.".into(),
                        vec![ip("/filter", "invalid", e.0)],
                    )
                })?;
                if e.uses_actor() {
                    return invalid(
                        "actor() and readable() are only allowed in profile rules.",
                        vec![ip(
                            "/filter",
                            "actor-not-allowed",
                            "use the read rule of the profile instead",
                        )],
                    );
                }
                // Filtering on a field you may not see gives the same error as an unknown field.
                let hidden: Option<&[String]> = visible_fields(t, &json!({}), actor, &cql2::NoRefs);
                if let Some(show) = hidden {
                    let bad: Vec<_> = e
                        .properties()
                        .into_iter()
                        .filter(|p| {
                            !META_FIELDS.contains(&p.as_str())
                                && !show
                                    .iter()
                                    .any(|s| p == s || p.starts_with(&format!("{s}.")))
                        })
                        .collect();
                    if !bad.is_empty() {
                        return invalid(
                            "Field is not queryable.",
                            bad.into_iter()
                                .map(|p| ip("/filter", "not-queryable", p))
                                .collect(),
                        );
                    }
                }
                if let Some(q) = &t.queryable {
                    let bad: Vec<_> = e
                        .properties()
                        .into_iter()
                        .filter(|p| {
                            !META_FIELDS.contains(&p.as_str())
                                && !q.iter().any(|s| p == s || p.starts_with(&format!("{s}.")))
                        })
                        .collect();
                    if !bad.is_empty() {
                        return invalid(
                            "Field is not queryable.",
                            bad.into_iter()
                                .map(|p| ip("/filter", "not-queryable", p))
                                .collect(),
                        );
                    }
                }
                Some(e)
            }
        };
        let filter_meta = filter.as_ref().is_some_and(|f| {
            f.properties()
                .iter()
                .any(|p| p == META_SUBJECT || p.starts_with("_meta."))
        });
        let includes = self.check_includes(t, req.include.as_deref().unwrap_or(&[]))?;
        let sort = self.check_sort(t, req.sort.as_deref().unwrap_or(&[]))?;
        let sorted = !sort.is_empty();
        // Sorted results page by offset (`o:40`); otherwise by subject id.
        let (subj_cursor, offset) = match (&req.cursor, sorted) {
            (Some(c), true) => match c.strip_prefix("o:").and_then(|n| n.parse::<usize>().ok()) {
                Some(n) => (None, n),
                None => {
                    return invalid(
                        "Invalid cursor.",
                        vec![ip(
                            "/cursor",
                            "invalid",
                            "use the next value of a sorted query",
                        )],
                    )
                }
            },
            (c, _) => (c.clone(), 0),
        };
        let page = req.page_size.unwrap_or(20).clamp(1, MAX_PAGE);
        let prefix = k_type_prefix(&type_name);
        let mut start = prefix.clone();
        if let Some(c) = &subj_cursor {
            start.extend_from_slice(c.as_bytes());
            start.push(0);
        }
        let end = prefix_end(&prefix);
        let ctx = actor.ctx();
        let rules = self.rule_refs(None);
        let reader = ReaderRefs {
            reg: self,
            actor,
            cache: RefCell::default(),
        };
        // Use the indexes when the filter and the mine rule allow it; otherwise scan.
        let mut conds: Vec<Expr> = filter.iter().cloned().collect();
        if req.mine {
            match &t.rules.mine {
                Some(m) => conds.push(m.clone()),
                None => conds.push(Expr::Bool(false)),
            }
        }
        let about = match &req.about {
            Some(id) if !about_allowed(t, actor) => {
                let _ = id;
                return Err(RegisterError::Forbidden);
            }
            Some(id) => Some(about_actor(id)),
            None => None,
        };
        // With `about`, plan on the mine rule for that person; the client filter is
        // still checked per resource below.
        let planned = match (&about, &t.rules.mine) {
            (Some(_), None) => Some(BTreeSet::new()),
            (Some(a), Some(m)) => self.plan(t, m, &a.ctx())?,
            (None, _) => self.plan(t, &Expr::And(conds), &ctx)?,
        };
        let candidates: Option<Vec<String>> = planned.map(|s| {
            s.into_iter()
                .filter(|x| subj_cursor.as_ref().is_none_or(|c| x > c))
                .collect()
        });
        let mut taken = 0;
        let mut results = Vec::new();
        let mut keys: Vec<Vec<Option<Value>>> = Vec::new();
        let mut next = None;
        'scan: loop {
            let batch: Vec<String> = match &candidates {
                Some(c) => {
                    let b: Vec<String> = c.iter().skip(taken).take(500).cloned().collect();
                    taken += b.len();
                    b
                }
                None => {
                    let rows = self.kv.range(&start, &end, 500)?;
                    if let Some((k, _)) = rows.last() {
                        start = k.clone();
                        start.push(0);
                    }
                    rows.iter()
                        .map(|(k, _)| String::from_utf8_lossy(&k[prefix.len()..]).to_string())
                        .collect()
                }
            };
            if batch.is_empty() {
                break;
            }
            for subject in batch {
                let Some(record) = self.load_record(&subject)? else {
                    continue;
                };
                if record.deleted || !readable_by(t, &record, actor, &rules) {
                    continue;
                }
                if req.mine && !rule_allows(&t.rules.mine, &record.state, actor, &rules) {
                    continue;
                }
                if let Some(a) = &about {
                    if !rule_allows(&t.rules.mine, &record.state, a, &rules) {
                        continue;
                    }
                }
                let allowed = visible_fields(t, &record.state, actor, &rules);
                if let Some(f) = &filter {
                    // You filter over what you may see: for a limited subject the filter
                    // only sees the shown fields, so it cannot probe hidden ones.
                    let mut doc = match allowed {
                        Some(show) => pick_fields(&record.state, show),
                        None => record.state.clone(),
                    };
                    if filter_meta {
                        doc["_meta"] = record.representation_with(Some(&[]))["_meta"].clone();
                        doc[META_SUBJECT] = json!(record.subject);
                    }
                    let matches = f.eval_with(&doc, &ctx, &reader);
                    if !matches {
                        continue;
                    }
                }
                if !sorted && results.len() == page {
                    next = Some(subject_cursor(&results));
                    break 'scan;
                }
                if sorted && keys.len() >= MAX_SORT {
                    return invalid(
                        "Too many results to sort.",
                        vec![ip(
                            "/sort",
                            "too-many",
                            format!("more than {MAX_SORT} matches; filter further"),
                        )],
                    );
                }
                let mut rep = record.representation_with(allowed);
                if sorted {
                    // Sort on what the actor sees, before `fields` narrows it.
                    keys.push(
                        sort.iter()
                            .map(|(f, _)| cql2::lookup_refs(&rep, f, &reader).into_iter().next())
                            .collect::<Vec<_>>(),
                    );
                }
                if let Some(fields) = &req.fields {
                    let meta = rep["_meta"].clone();
                    rep = pick_fields(&rep, fields);
                    rep["_meta"] = meta;
                }
                results.push(rep);
            }
        }
        if sorted {
            let mut rows: Vec<(Vec<Option<Value>>, Value)> =
                keys.into_iter().zip(results).collect();
            rows.sort_by(|a, b| {
                for (i, (_, desc)) in sort.iter().enumerate() {
                    let o = cmp_sort(&a.0[i], &b.0[i], *desc);
                    if o != std::cmp::Ordering::Equal {
                        return o;
                    }
                }
                std::cmp::Ordering::Equal
            });
            let total = rows.len();
            results = rows
                .into_iter()
                .skip(offset)
                .take(page)
                .map(|(_, r)| r)
                .collect();
            next = (offset + page < total).then(|| format!("o:{}", offset + page));
        }
        if !includes.is_empty() {
            for rep in results.iter_mut() {
                let subject = rep["_meta"]["subject"].as_str().unwrap_or("").to_string();
                rep["_included"] = self.included(actor, &subject, rep, &includes)?;
            }
        }
        Ok(json!({ "results": results, "next": next, "feedCursor": feed_cursor.to_string() }))
    }

    /// Check the sort keys: queryable fields (paths through references too) or
    /// `_meta.created` / `_meta.updated`. At most three.
    fn check_sort(
        &self,
        t: &SubjectType,
        keys: &[SortKey],
    ) -> Result<Vec<(String, bool)>, RegisterError> {
        if keys.len() > 3 {
            return invalid(
                "Too many sort keys.",
                vec![ip("/sort", "too-many", "at most 3")],
            );
        }
        let mut out = Vec::new();
        for (i, k) in keys.iter().enumerate() {
            let f = &k.field;
            let meta = f == "_meta.created" || f == "_meta.updated";
            let ok = meta
                || t.queryable
                    .as_ref()
                    .is_none_or(|q| q.iter().any(|s| f == s || f.starts_with(&format!("{s}."))));
            if !ok {
                return invalid(
                    "Field is not queryable.",
                    vec![ip(format!("/sort/{i}/field"), "not-queryable", f.clone())],
                );
            }
            let desc = match k.order.as_deref() {
                None | Some("asc") => false,
                Some("desc") => true,
                Some(o) => {
                    return invalid(
                        "Unknown sort order.",
                        vec![ip(
                            format!("/sort/{i}/order"),
                            "invalid",
                            format!("{o}: use asc or desc"),
                        )],
                    )
                }
            };
            out.push((f.clone(), desc));
        }
        Ok(out)
    }

    /// Check the includes of a query against the profiles.
    fn check_includes<'a>(
        &self,
        t: &SubjectType,
        list: &'a [Include],
    ) -> Result<Vec<(String, &'a Include)>, RegisterError> {
        if list.len() > MAX_INCLUDES {
            return invalid(
                "Too many includes.",
                vec![ip(
                    "/include",
                    "too-many",
                    format!("at most {MAX_INCLUDES}"),
                )],
            );
        }
        let ps = self.profiles();
        let mut out = Vec::new();
        for (i, inc) in list.iter().enumerate() {
            let at = format!("/include/{i}");
            let name = match (&inc.reference, &inc.type_name, &inc.via) {
                (Some(r), None, None) => {
                    if !t.references.iter().any(|x| x == r) {
                        return invalid(
                            "Unknown reference.",
                            vec![ip(
                                at,
                                "unknown-ref",
                                format!("{r} is not a reference of {}", t.name),
                            )],
                        );
                    }
                    r.clone()
                }
                (None, Some(ty), Some(via)) => {
                    let ok = ps
                        .subject_type(ty)
                        .is_some_and(|(p, n)| p.types[n].references.iter().any(|x| x == via));
                    if !ok {
                        return invalid(
                            "Unknown reference.",
                            vec![ip(
                                at,
                                "unknown-ref",
                                format!("{via} is not a reference of {ty}"),
                            )],
                        );
                    }
                    ty.clone()
                }
                _ => {
                    return invalid(
                        "An include has either `ref`, or `type` and `via`.",
                        vec![ip(at, "invalid", "use {ref} or {type, via}")],
                    )
                }
            };
            out.push((inc.name.clone().unwrap_or(name), inc));
        }
        Ok(out)
    }

    /// The included resources of one result, as this actor may see them.
    fn included(
        &self,
        actor: &Actor,
        subject: &str,
        rep: &Value,
        includes: &[(String, &Include)],
    ) -> Result<Value, RegisterError> {
        let show =
            |r: &SubjectRecord, fields: &Option<Vec<String>>, via: Option<&str>| -> Option<Value> {
                let ps = self.profiles();
                let (p, n) = ps.subject_type(&r.type_name)?;
                let ty = &p.types[n];
                let refs = self.rule_refs(None);
                if r.deleted || !readable_by(ty, r, actor, &refs) {
                    return None;
                }
                let mut v = r.representation_with(visible_fields(ty, &r.state, actor, &refs));
                // The index is not permission to disclose the relationship. Match
                // against the caller's projection, before narrowing to requested fields.
                if let Some(field) = via {
                    if !cql2::lookup(&v, field)
                        .into_iter()
                        .any(|value| value.as_str() == Some(subject))
                    {
                        return None;
                    }
                }
                if let Some(f) = fields {
                    let meta = v["_meta"].clone();
                    v = pick_fields(&v, f);
                    v["_meta"] = meta;
                }
                Some(v)
            };
        let mut out = json!({});
        for (name, inc) in includes {
            if let Some(r) = &inc.reference {
                // What the actor sees of the result decides what it points at.
                let mut found = Vec::new();
                for target in cql2::lookup(rep, r).into_iter().filter_map(|v| v.as_str()) {
                    if let Some(v) = self
                        .load_record(target)?
                        .and_then(|t| show(&t, &inc.fields, None))
                    {
                        found.push(v);
                    }
                }
                if !found.is_empty() {
                    // One reference field holding one id gives an object; a list gives a list.
                    let single = rep
                        .pointer(&format!("/{}", r.replace('.', "/")))
                        .is_some_and(|v| v.is_string());
                    out[name] = if single {
                        found.remove(0)
                    } else {
                        Value::Array(found)
                    };
                }
            } else if let (Some(ty), Some(via)) = (&inc.type_name, &inc.via) {
                let prefix = k_idx_value(ty, via, &Value::from(subject).to_string());
                let mut recs: Vec<SubjectRecord> = Vec::new();
                for (k, _) in self.kv.range(&prefix, &prefix_end(&prefix), usize::MAX)? {
                    if let Some(r) =
                        self.load_record(&String::from_utf8_lossy(&k[prefix.len()..]))?
                    {
                        recs.push(r);
                    }
                }
                recs.sort_by_key(|r| std::cmp::Reverse(r.sequence));
                let limit = inc.limit.unwrap_or(20).clamp(1, MAX_PAGE);
                let list: Vec<Value> = recs
                    .iter()
                    .filter_map(|r| show(r, &inc.fields, Some(via)))
                    .take(limit)
                    .collect();
                out[name] = Value::Array(list);
            }
        }
        Ok(out)
    }

    // ---------- writes ----------

    /// `POST /events`: a CloudEvent of a profile event type, a `json.commit` or a
    /// `json.commit.transaction`. All or nothing.
    pub async fn submit(&self, actor: &Actor, envelope: Value) -> Result<SubmitOk, RegisterError> {
        self.submit_with(actor, envelope, &[]).await
    }

    /// Is `actor` allowed to do this handeling, and is its `data` valid input? For a
    /// handeling that a module decides on: checked before the module sees it. Judged on
    /// the current state of the subject (an empty object when there is none yet).
    pub fn check_handeling(&self, actor: &Actor, envelope: &Value) -> Result<(), RegisterError> {
        let ty = envelope["type"].as_str().unwrap_or("");
        let Some(p) = self.profiles().action(ty) else {
            return Ok(());
        };
        let a = &p.actions[ty];
        if let Some(schema) = &a.input {
            let data = envelope.get("data").cloned().unwrap_or(json!({}));
            if data.get("commits").is_none() {
                let errs = profile::schema_errors(schema, &data);
                if !errs.is_empty() {
                    return invalid(
                        "The handeling's data is not valid.",
                        errs.into_iter()
                            .map(|(p, c, r)| ip(format!("/data{p}"), c, r))
                            .collect(),
                    );
                }
            }
        }
        if actor.admin {
            return Ok(());
        }
        if let Some(rule) = &a.rule {
            let subject = envelope["subject"].as_str().unwrap_or("");
            let on = self
                .load_record(subject)?
                .filter(|r| !r.deleted)
                .map(|r| r.state)
                .unwrap_or_else(|| json!({}));
            if !rule.eval_with(&on, &actor.ctx(), &self.rule_refs(None)) {
                return Err(RegisterError::Forbidden);
            }
        }
        Ok(())
    }

    /// The handelingen of these profiles that `actor` may do now on `subject`, by the
    /// action rules alone (a module may narrow it further): type, title, input schema.
    pub fn possible_handelingen(
        &self,
        actor: &Actor,
        subject: &str,
        profiles: &[String],
    ) -> Result<Vec<Value>, RegisterError> {
        let on = self
            .load_record(subject)?
            .filter(|r| !r.deleted)
            .map(|r| r.state)
            .unwrap_or_else(|| json!({}));
        let ps = self.profiles();
        let refs = self.rule_refs(None);
        let mut out = Vec::new();
        for pid in profiles {
            let Some(p) = ps.by_id.get(pid) else {
                continue;
            };
            let mut names: Vec<&String> = p.actions.keys().collect();
            names.sort();
            for n in names {
                let a = &p.actions[n];
                let ok = actor.admin
                    || a.rule
                        .as_ref()
                        .map(|r| r.eval_with(&on, &actor.ctx(), &refs))
                        .unwrap_or(false);
                if ok {
                    out.push(json!({ "type": n, "title": a.title, "input": a.input_raw, "module": a.module }));
                }
            }
        }
        Ok(out)
    }

    /// Like [`Register::submit`], with the profiles whose types a module writes on its
    /// own authority (`trust`): for those, commits need no matching spec and no rule, and
    /// a handeling of such a profile skips its own rule. The module decided.
    pub async fn submit_with(
        &self,
        actor: &Actor,
        envelope: Value,
        trust: &[String],
    ) -> Result<SubmitOk, RegisterError> {
        let body = envelope.to_string();
        let obj = match envelope.as_object() {
            Some(o) => o,
            None => {
                return invalid(
                    "Body must be a CloudEvent object.",
                    vec![ip("/", "type", "expected an object")],
                )
            }
        };
        let mut errors = Vec::new();
        for f in ["specversion", "id", "source", "type", "subject"] {
            if obj
                .get(f)
                .and_then(|v| v.as_str())
                .map(|s| s.is_empty())
                .unwrap_or(true)
            {
                errors.push(ip(format!("/{f}"), "required", format!("{f} is required")));
            }
        }
        if obj
            .get("specversion")
            .and_then(|v| v.as_str())
            .is_some_and(|v| v != "1.0")
        {
            errors.push(ip("/specversion", "unsupported", "only CloudEvents 1.0"));
        }
        if !errors.is_empty() {
            return invalid("Not a valid CloudEvent.", errors);
        }
        // With `trust` the caller checked it, or a module moves what is already there.
        if trust.is_empty() {
            self.check_bijlagen(actor, &envelope)?;
        }
        let id = obj["id"].as_str().unwrap().to_string();
        let source = obj["source"].as_str().unwrap().to_string();
        let event_type = obj["type"].as_str().unwrap().to_string();
        let subject = obj["subject"].as_str().unwrap().to_string();

        let _guard = self.write_lock.lock().await;

        // Idempotency on source + id (CloudEvents uniqueness), bound to the caller.
        if let Some(b) = self.kv.get(&k_idem(&source, &id))? {
            let rec: IdempotencyRecord = parse_json(&b)?;
            if rec.actor == actor.id && rec.body == body {
                return Ok(SubmitOk {
                    replayed: true,
                    body: rec.response,
                });
            }
            return Err(RegisterError::Conflict(
                "An event with this source and id was already processed. Use a new id.".into(),
            ));
        }

        let time = obj
            .get("time")
            .and_then(|t| t.as_str())
            .map(String::from)
            .unwrap_or_else(now);
        let mut overlay: HashMap<String, Option<SubjectRecord>> = HashMap::new();
        let counters: RefCell<HashMap<String, u64>> = RefCell::default();
        let mut changes: Vec<Change> = Vec::new();
        let mut stale = Vec::new();
        let mut errors = Vec::new();

        let bare = event_type == TYPE_COMMIT || event_type == TYPE_TRANSACTION;
        let profile = if bare {
            None
        } else {
            match self.profiles().action(&event_type) {
                Some(p) => Some(p),
                None => {
                    return invalid(
                        "Unknown event type.",
                        vec![ip(
                            "/type",
                            "unknown-type",
                            format!("{event_type} is not an action of a registered profile"),
                        )],
                    )
                }
            }
        };
        let action = profile.as_ref().map(|p| &p.actions[&event_type]);
        if let (Some(p), Some(a)) = (&profile, action) {
            if !actor.admin && !trust.iter().any(|t| t == &p.id) {
                if let Some(m) = &a.module {
                    return invalid(
                        "This handeling is decided by a module.",
                        vec![ip(
                            "/type",
                            "module",
                            format!("{event_type} goes through module {m}, which is not running"),
                        )],
                    );
                }
                if a.rule.is_some() {
                    self.check_handeling(actor, &envelope)?;
                }
            }
        }
        let data = obj.get("data");
        let list = data.and_then(|d| d.get("commits"));
        let commits: Vec<(String, Value)> = if event_type == TYPE_TRANSACTION || list.is_some() {
            match list.and_then(|c| c.as_array()) {
                Some(list) if !list.is_empty() && list.len() <= MAX_COMMITS => list
                    .iter()
                    .enumerate()
                    .map(|(i, c)| (format!("/data/commits/{i}"), c.clone()))
                    .collect(),
                _ => {
                    return invalid(
                        "data.commits needs 1 to 100 commits.",
                        vec![ip(
                            "/data/commits",
                            "required",
                            "non-empty list, at most 100",
                        )],
                    )
                }
            }
        } else {
            match data {
                Some(Value::Object(d)) => {
                    // One commit: it is about the subject of the event.
                    let mut d = d.clone();
                    // Plain form data for a handeling (its `input`): the action's own
                    // commit spec says whether it updates the subject or creates it.
                    let plain = !["resourceData", "patch", "deleted"]
                        .iter()
                        .any(|k| d.contains_key(*k));
                    if let (true, Some(a)) = (plain, action) {
                        let exists = self.load_record(&subject)?.is_some_and(|r| !r.deleted);
                        let want = if exists {
                            CommitOp::Update
                        } else {
                            CommitOp::Create
                        };
                        if let Some(spec) = a.commits.iter().find(|c| c.op == want) {
                            let form = Value::Object(std::mem::take(&mut d));
                            match want {
                                CommitOp::Update => {
                                    d.insert("patch".into(), form);
                                }
                                _ => {
                                    d.insert("type".into(), json!(spec.type_name));
                                    d.insert("resourceData".into(), form);
                                }
                            }
                        }
                    }
                    d.entry("resourceId")
                        .or_insert_with(|| Value::String(subject.clone()));
                    vec![("/data".into(), Value::Object(d))]
                }
                _ => {
                    return invalid(
                        "data must be a commit (or hold data.commits).",
                        vec![ip("/data", "required", "object expected")],
                    )
                }
            }
        };
        let many = commits.len() > 1 || event_type == TYPE_TRANSACTION;
        for (i, (ptr, commit)) in commits.into_iter().enumerate() {
            let commit_id = if many {
                format!("{id}:{i}")
            } else {
                id.clone()
            };
            let mut event = envelope.clone();
            if let Some(o) = event.as_object_mut() {
                o.remove("data");
                if many {
                    o.insert("transactionid".into(), json!(id));
                    // What the handeling as a whole is about; each event's own subject
                    // is the resource its commit touches.
                    if let Some(subject) = envelope["subject"].as_str() {
                        o.insert("transactionsubject".into(), json!(subject));
                    }
                }
            }
            event["id"] = json!(commit_id);
            event["time"] = json!(time);
            event["actor"] = json!(actor.id);
            event["datacontenttype"] = json!("application/json");
            if bare {
                event["type"] = json!(TYPE_COMMIT);
            }
            let ctx = CommitCtx {
                ptr: &ptr,
                commit_id: &commit_id,
                time: &time,
                action: profile.as_deref().zip(action),
                counters: &counters,
                trust,
            };
            match self.apply_commit(actor, &ctx, &commit, event, &mut overlay)? {
                Ok(c) => changes.push(c),
                Err(CommitProblem::Invalid(p)) => errors.extend(p),
                Err(CommitProblem::Stale(p)) => stale.push(p),
                Err(CommitProblem::Forbidden) => return Err(RegisterError::Forbidden),
            }
        }
        if !errors.is_empty() {
            return invalid("Rejected, nothing stored.", errors);
        }
        if !stale.is_empty() {
            return Err(RegisterError::Stale(stale));
        }

        // Assign sequence numbers and write everything in one batch.
        let mut seq = self.head()?;
        let mut ops = Vec::new();
        let mut stored = Vec::new();
        let mut summary = Vec::new();
        let mut final_records: HashMap<String, SubjectRecord> = HashMap::new();
        for mut c in changes {
            seq += 1;
            c.event["sequence"] = json!(seq.to_string());
            c.event["sequencetype"] = json!("Integer");
            c.record.sequence = seq;
            ops.push(Op::Put(k_log(seq), c.event.to_string().into_bytes()));
            ops.push(Op::Put(k_subjlog(&c.subject, seq), vec![]));
            if c.new_subject {
                ops.push(Op::Put(
                    k_type_index(&c.record.type_name, &c.subject),
                    vec![],
                ));
            }
            summary.push(
                json!({ "id": c.event["id"], "subject": c.subject, "sequence": seq.to_string() }),
            );
            stored.push(Arc::new(StoredEvent {
                sequence: seq,
                subject: c.subject.clone(),
                event: c.event,
            }));
            final_records.insert(c.subject.clone(), c.record);
        }
        {
            // Keep the indexes in step, in the same batch.
            let ps = self.profiles();
            let keys = |r: &SubjectRecord| {
                ps.subject_type(&r.type_name)
                    .map(|(p, n)| index_keys(&p.types[n], r))
                    .unwrap_or_default()
            };
            for (subject, record) in &final_records {
                let new = keys(record);
                let old = self
                    .load_record(subject)?
                    .map(|r| keys(&r))
                    .unwrap_or_default();
                ops.extend(old.difference(&new).map(|k| Op::Delete(k.clone())));
                ops.extend(new.difference(&old).map(|k| Op::Put(k.clone(), vec![])));
            }
        }
        for (subject, record) in &final_records {
            ops.push(Op::Put(
                k_state(subject),
                serde_json::to_vec(record).unwrap(),
            ));
        }
        ops.push(Op::Put(K_SEQ.to_vec(), seq.to_string().into_bytes()));
        for (key, n) in counters.borrow().iter() {
            ops.push(Op::Put(k_counter(key), n.to_string().into_bytes()));
        }
        let response =
            json!({ "transactionId": id, "sequence": seq.to_string(), "events": summary });
        let idem = IdempotencyRecord {
            actor: actor.id.clone(),
            body,
            response: response.clone(),
        };
        ops.push(Op::Put(
            k_idem(&source, &id),
            serde_json::to_vec(&idem).unwrap(),
        ));
        self.kv.apply_batch(ops)?;
        for e in stored {
            let _ = self.tx.send(e);
        }
        Ok(SubmitOk {
            replayed: false,
            body: response,
        })
    }

    /// Remove a resource for good (privacy, bewaartermijn): its state and index entries
    /// go, and its events stay in the log only as a redacted shell (envelope without
    /// data or actor), so sequence numbers and cursors keep working. With `cascade`,
    /// what refers to it (references in the profiles) goes too, up to three levels.
    /// Admin only. Returns the purged subjects.
    pub async fn purge(
        &self,
        actor: &Actor,
        subject: &str,
        cascade: bool,
    ) -> Result<Vec<String>, RegisterError> {
        if !actor.admin {
            return Err(RegisterError::Forbidden);
        }
        let _guard = self.write_lock.lock().await;
        if self.load_record(subject)?.is_none() {
            return Err(RegisterError::NotFound);
        }
        let mut todo = vec![(subject.to_string(), 0usize)];
        let mut done: Vec<String> = Vec::new();
        while let Some((s, depth)) = todo.pop() {
            if done.contains(&s) {
                continue;
            }
            if cascade && depth < 3 {
                for r in self.referrers(&s)? {
                    todo.push((r, depth + 1));
                }
            }
            self.purge_one(&s)?;
            done.push(s);
        }
        Ok(done)
    }

    /// Resources whose reference field holds `subject`, from the indexes.
    fn referrers(&self, subject: &str) -> Result<Vec<String>, RegisterError> {
        let refs: Vec<(String, String)> = {
            let ps = self.profiles();
            ps.by_id
                .values()
                .flat_map(|p| {
                    p.types.iter().flat_map(|(name, t)| {
                        t.references.iter().map(move |r| (name.clone(), r.clone()))
                    })
                })
                .collect()
        };
        let mut out = Vec::new();
        for (type_name, field) in refs {
            let prefix = k_idx_value(&type_name, &field, &Value::from(subject).to_string());
            for (k, _) in self.kv.range(&prefix, &prefix_end(&prefix), usize::MAX)? {
                out.push(String::from_utf8_lossy(&k[prefix.len()..]).to_string());
            }
        }
        Ok(out)
    }

    fn purge_one(&self, subject: &str) -> Result<(), RegisterError> {
        let Some(record) = self.load_record(subject)? else {
            return Ok(());
        };
        let mut ops = Vec::new();
        let prefix = k_subjlog_prefix(subject);
        let redacted = now();
        for (k, _) in self.kv.range(&prefix, &prefix_end(&prefix), usize::MAX)? {
            let seq: u64 = String::from_utf8_lossy(&k[prefix.len()..])
                .parse()
                .unwrap_or(0);
            if let Some(e) = self.read_event(seq)? {
                let source = e["source"].as_str().unwrap_or("");
                let tx = e["transactionid"]
                    .as_str()
                    .or(e["id"].as_str())
                    .unwrap_or("");
                ops.push(Op::Delete(k_idem(source, tx)));
                let mut shell = json!({ "redacted": redacted });
                for f in [
                    "specversion",
                    "id",
                    "source",
                    "type",
                    "subject",
                    "time",
                    "sequence",
                    "sequencetype",
                    "transactionid",
                ] {
                    if let Some(v) = e.get(f) {
                        shell[f] = v.clone();
                    }
                }
                ops.push(Op::Put(k_log(seq), shell.to_string().into_bytes()));
            }
            ops.push(Op::Delete(k));
        }
        {
            let ps = self.profiles();
            if let Some((p, n)) = ps.subject_type(&record.type_name) {
                ops.extend(index_keys(&p.types[n], &record).into_iter().map(Op::Delete));
            }
        }
        ops.push(Op::Delete(k_type_index(&record.type_name, subject)));
        ops.push(Op::Delete(k_state(subject)));
        self.kv.apply_batch(ops)?;
        Ok(())
    }

    /// Purge everything past its bewaartermijn at `at`, with cascade. Returns the
    /// purged subjects.
    pub async fn sweep(&self, at: DateTime<Utc>) -> Result<Vec<String>, RegisterError> {
        let system = Actor {
            id: "urn:openevents:retention".into(),
            claims: json!({}),
            admin: true,
        };
        let mut out = Vec::new();
        for s in self.expired(at)? {
            match self.purge(&system, &s, true).await {
                Ok(list) => out.extend(list),
                Err(RegisterError::NotFound) => {} // already gone through a cascade
                Err(e) => return Err(e),
            }
        }
        Ok(out)
    }

    /// The bewaartermijn of one subject, for whoever may read it: `None` when the type has
    /// no retention, `Some(None)` while the start field is still empty, else the moment.
    #[allow(clippy::type_complexity)]
    pub fn retention_of(
        &self,
        actor: &Actor,
        subject: &str,
    ) -> Result<Option<(String, Option<DateTime<Utc>>)>, RegisterError> {
        let Some(r) = self.load_record(subject)? else {
            return Err(RegisterError::NotFound);
        };
        let ps = self.profiles();
        let refs = self.rule_refs(None);
        match ps.subject_type(&r.type_name) {
            Some((p, name)) if actor.admin || readable_by(&p.types[name], &r, actor, &refs) => {
                Ok(p.types[name]
                    .retention
                    .as_ref()
                    .map(|ret| (ret.keep_text(), ret.expires_with(&r.state, &refs))))
            }
            _ => Err(RegisterError::NotFound),
        }
    }

    /// Resources past their bewaartermijn (`retention` in the profile) at `at`.
    pub fn expired(&self, at: DateTime<Utc>) -> Result<Vec<String>, RegisterError> {
        let types: Vec<(String, Arc<Profile>)> = {
            let ps = self.profiles();
            ps.by_id
                .values()
                .flat_map(|p| {
                    p.types
                        .iter()
                        .filter(|(_, t)| t.retention.is_some())
                        .map(move |(n, _)| (n.clone(), p.clone()))
                })
                .collect()
        };
        let mut out = Vec::new();
        let refs = self.rule_refs(None);
        for (name, p) in types {
            let ret = p.types[&name].retention.as_ref().unwrap();
            let tp = k_type_prefix(&name);
            for (k, _) in self.kv.range(&tp, &prefix_end(&tp), usize::MAX)? {
                let subject = String::from_utf8_lossy(&k[tp.len()..]).to_string();
                if let Some(r) = self.load_record(&subject)? {
                    if ret.expires_with(&r.state, &refs).is_some_and(|t| t <= at) {
                        out.push(subject);
                    }
                }
            }
        }
        Ok(out)
    }

    fn current(
        &self,
        subject: &str,
        overlay: &mut HashMap<String, Option<SubjectRecord>>,
    ) -> Result<Option<SubjectRecord>, RegisterError> {
        if let Some(r) = overlay.get(subject) {
            return Ok(r.clone());
        }
        let r = self.load_record(subject)?;
        overlay.insert(subject.to_string(), r.clone());
        Ok(r)
    }

    fn check_write(
        &self,
        t: &SubjectType,
        before: Option<&SubjectRecord>,
        after_state: &Value,
        actor: &Actor,
        refs: &dyn Refs,
    ) -> bool {
        if actor.admin {
            return true;
        }
        match before {
            Some(b) if !b.deleted => rule_allows(&t.rules.write, &b.state, actor, refs),
            _ => {
                let r = if t.rules.create.is_some() {
                    &t.rules.create
                } else {
                    &t.rules.write
                };
                rule_allows(r, after_state, actor, refs)
            }
        }
    }

    /// Check and apply one commit. With an action, the commit must match one of its
    /// specs; the spec's `set` is added and its rule (or the type's rules) decides.
    /// Without one (a bare `json.commit`), the type must allow commits.
    fn apply_commit(
        &self,
        actor: &Actor,
        ctx: &CommitCtx,
        commit: &Value,
        mut event: Value,
        overlay: &mut HashMap<String, Option<SubjectRecord>>,
    ) -> Result<Result<Change, CommitProblem>, RegisterError> {
        let ptr = ctx.ptr;
        let bad = |at: &str, code: &str, reason: String| {
            Ok(Err(CommitProblem::Invalid(vec![ip(
                format!("{ptr}{at}"),
                code,
                reason,
            )])))
        };
        let Some(c) = commit.as_object() else {
            return bad("", "invalid", "a commit must be an object".into());
        };
        let Some(resource_id) = c
            .get("resourceId")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(String::from)
        else {
            return bad("/resourceId", "required", "resourceId is required".into());
        };
        let deleted = c.get("deleted").and_then(|v| v.as_bool()) == Some(true);
        let op = match (c.get("resourceData"), c.get("patch"), deleted) {
            (Some(_), None, false) => CommitOp::Create,
            (None, Some(_), false) => CommitOp::Update,
            (None, None, true) => CommitOp::Delete,
            _ => {
                return bad(
                    "",
                    "one-operation",
                    "a commit needs exactly one of resourceData, patch or deleted: true".into(),
                )
            }
        };
        let before = self.current(&resource_id, overlay)?;
        let live_before = before.as_ref().filter(|b| !b.deleted).cloned();

        // Type: from the stored resource, or from `type` / `schema` for a new one. In an
        // action with one create, the type may be left out.
        let declared = c
            .get("type")
            .or_else(|| c.get("schema"))
            .and_then(|v| v.as_str())
            .map(String::from)
            .or_else(|| {
                let (_, a) = ctx.action?;
                let mut creates = a.commits.iter().filter(|s| s.op == CommitOp::Create);
                match (creates.next(), creates.next()) {
                    (Some(s), None) if live_before.is_none() => Some(s.type_name.clone()),
                    _ => None,
                }
            });
        let ps = self.profiles();
        let type_name = match (&live_before, &declared) {
            (Some(b), Some(d)) if !type_matches(&b.type_name, d) => {
                return bad(
                    "/type",
                    "type-mismatch",
                    format!("{resource_id} is a {}", b.type_name),
                );
            }
            (Some(b), _) => b.type_name.clone(),
            (None, Some(d)) => match ps.type_owner.keys().find(|t| type_matches(t, d)) {
                Some(t) => t.clone(),
                None => {
                    return bad(
                        "/type",
                        "unknown-type",
                        format!("{d} is not a registered type"),
                    )
                }
            },
            (None, None) => {
                return bad(
                    "/type",
                    "required",
                    "type (or schema) is required for a new resource".into(),
                )
            }
        };
        let (profile, _) = ps.subject_type(&type_name).expect("type is registered");
        drop(ps);
        let t = &profile.types[&type_name];
        let trusted = ctx.trust.iter().any(|p| p == &profile.id);

        match (op, &live_before) {
            (CommitOp::Create, Some(_)) if ctx.action.is_some() => {
                return bad(
                    "/resourceId",
                    "exists",
                    format!("{resource_id} already exists"),
                )
            }
            (CommitOp::Update | CommitOp::Delete, None) => {
                return bad(
                    "/resourceId",
                    "not-found",
                    format!("{resource_id} does not exist"),
                )
            }
            _ => {}
        }

        let mut commit = c.clone();
        commit.insert("resourceId".into(), json!(resource_id));
        if live_before.is_none() {
            commit.insert("type".into(), json!(type_name));
        }
        let spec: Option<&CommitSpec> = match ctx.action {
            None => {
                if !t.allow_commits && !trusted {
                    return bad(
                        "",
                        "commits-not-allowed",
                        format!("{type_name} only accepts the actions of its profile"),
                    );
                }
                None
            }
            Some((_, a)) => 'spec: {
                let Some(spec) = a
                    .commits
                    .iter()
                    .find(|s| s.type_name == type_name && s.op == op)
                else {
                    if trusted {
                        break 'spec None;
                    }
                    return bad(
                        "",
                        "not-allowed",
                        format!("{} does not allow a {} of {type_name}", a.name, op.name()),
                    );
                };
                let body_key = match op {
                    CommitOp::Create => Some("resourceData"),
                    CommitOp::Update => Some("patch"),
                    CommitOp::Delete => None,
                };
                if let Some(key) = body_key {
                    let Some(body) = commit.get_mut(key).and_then(|b| b.as_object_mut()) else {
                        return bad(&format!("/{key}"), "invalid", "object expected".into());
                    };
                    if let Some(fields) = &spec.fields {
                        let extra: Vec<String> = body
                            .keys()
                            .filter(|k| !fields.contains(k))
                            .cloned()
                            .collect();
                        if !extra.is_empty() {
                            return Ok(Err(CommitProblem::Invalid(
                                extra
                                    .into_iter()
                                    .map(|k| {
                                        ip(
                                            format!("{ptr}/{key}/{k}"),
                                            "field-not-allowed",
                                            format!("{} does not let you set {k}", a.name),
                                        )
                                    })
                                    .collect(),
                            )));
                        }
                    }
                    for (k, v) in &spec.set {
                        let v = render_counters(v, ctx, self.kv.as_ref())?;
                        body.insert(k.clone(), profile::render_set(&v, &actor.id, ctx.time));
                    }
                    for (k, v) in &spec.default {
                        let empty = match body.get(k) {
                            None | Some(Value::Null) => true,
                            Some(Value::String(s)) => s.is_empty(),
                            _ => false,
                        };
                        if empty {
                            let v = render_counters(v, ctx, self.kv.as_ref())?;
                            body.insert(k.clone(), profile::render_set(&v, &actor.id, ctx.time));
                        }
                    }
                }
                Some(spec)
            }
        };
        // Modules (trusted) may number things too, with a top-level field
        // `{ "$counter": "MOR-{jaar}-{n:6}" }`. An object, not a string, so that text
        // a resident typed and a module copied can never become a counter.
        if trusted && spec.is_none() {
            for key in ["resourceData", "patch"] {
                let Some(Value::Object(body)) = commit.get_mut(key) else {
                    continue;
                };
                for v in body.values_mut() {
                    let format = match v {
                        Value::Object(m) if m.len() == 1 => {
                            m.get("$counter").and_then(|f| f.as_str())
                        }
                        _ => None,
                    };
                    if let Some(f) = format.map(|f| format!("$counter:{f}")) {
                        *v = render_counters(&Value::String(f), ctx, self.kv.as_ref())?;
                    }
                }
            }
        }

        if let Some(expected) = commit.get("previousCommit").and_then(|v| v.as_str()) {
            let head = live_before
                .as_ref()
                .map(|b| b.head.as_str())
                .unwrap_or("none");
            if head != expected {
                return Ok(Err(CommitProblem::Stale(ip(
                    format!("{ptr}/previousCommit"),
                    "stale",
                    format!("{resource_id} has changed; the last commit is {head}"),
                ))));
            }
        }

        let new_state = match op {
            CommitOp::Delete => live_before.as_ref().unwrap().state.clone(),
            CommitOp::Create => commit["resourceData"].clone(),
            CommitOp::Update => {
                let mut s = live_before.as_ref().unwrap().state.clone();
                profile::merge_patch(&mut s, &commit["patch"]);
                s
            }
        };
        if !new_state.is_object() {
            return bad("", "invalid", "the resource must be a JSON object".into());
        }
        if !deleted {
            if let Some(schema) = &t.schema {
                let errs = profile::schema_errors(schema, &new_state);
                if !errs.is_empty() {
                    return Ok(Err(CommitProblem::Invalid(
                        errs.into_iter()
                            .map(|(p, c, r)| ip(format!("{ptr}{p}"), c, r))
                            .collect(),
                    )));
                }
            }
        }
        let allowed = {
            let refs = self.rule_refs(Some(&*overlay));
            match spec.and_then(|s| s.rule.as_ref()) {
                _ if actor.admin || trusted => true,
                // A create is judged on the new resource, a change on what it was.
                Some(rule) => {
                    let on = match &live_before {
                        Some(b) if op != CommitOp::Create => &b.state,
                        _ => &new_state,
                    };
                    rule.eval_with(on, &actor.ctx(), &refs)
                }
                None => self.check_write(t, live_before.as_ref(), &new_state, actor, &refs),
            }
        };
        if !allowed {
            return Ok(Err(CommitProblem::Forbidden));
        }

        event["subject"] = json!(resource_id);
        event["data"] = Value::Object(commit);
        let record = SubjectRecord {
            subject: resource_id.clone(),
            type_name: type_name.clone(),
            state: new_state,
            head: ctx.commit_id.to_string(),
            sequence: 0,
            deleted,
            created: live_before
                .as_ref()
                .map(|b| b.created.clone())
                .unwrap_or_else(|| ctx.time.to_string()),
            updated: ctx.time.to_string(),
        };
        let new_subject = before.is_none();
        overlay.insert(resource_id.clone(), Some(record.clone()));
        Ok(Ok(Change {
            subject: resource_id,
            event,
            record,
            new_subject,
        }))
    }
}

/// Where a commit sits in the request, and the action it belongs to.
struct CommitCtx<'a> {
    ptr: &'a str,
    commit_id: &'a str,
    time: &'a str,
    action: Option<(&'a Profile, &'a Action)>,
    /// Counters used in this transaction: key (format with the year) to last number.
    counters: &'a RefCell<HashMap<String, u64>>,
    /// Profiles whose types a module writes on its own authority.
    trust: &'a [String],
}

/// Fill in `$counter:<format>` placeholders with the next number of that counter.
fn render_counters(v: &Value, ctx: &CommitCtx, kv: &dyn KvStore) -> Result<Value, RegisterError> {
    Ok(match v {
        Value::String(s) if s.starts_with("$counter:") => {
            let format = &s["$counter:".len()..];
            let jaar = ctx.time.get(..4).unwrap_or("0000");
            let key = format.replace("{jaar}", jaar);
            let mut counters = ctx.counters.borrow_mut();
            let last = match counters.get(&key) {
                Some(n) => *n,
                None => match kv.get(&k_counter(&key))? {
                    Some(b) => String::from_utf8_lossy(&b).parse().unwrap_or(0),
                    None => 0,
                },
            };
            let n = last + 1;
            counters.insert(key.clone(), n);
            let mut out = key.replace("{n}", &n.to_string());
            if let Some(i) = out.find("{n:") {
                if let Some(j) = out[i..].find('}') {
                    let width: usize = out[i + 3..i + j].parse().unwrap_or(0);
                    out.replace_range(i..i + j + 1, &format!("{n:0width$}"));
                }
            }
            Value::String(out)
        }
        Value::Object(m) => Value::Object(
            m.iter()
                .map(|(k, v)| Ok((k.clone(), render_counters(v, ctx, kv)?)))
                .collect::<Result<_, RegisterError>>()?,
        ),
        Value::Array(items) => Value::Array(
            items
                .iter()
                .map(|v| render_counters(v, ctx, kv))
                .collect::<Result<_, _>>()?,
        ),
        other => other.clone(),
    })
}

#[derive(Debug, Clone, Copy)]
pub enum Visibility {
    Hidden,
    Limited,
    Full,
}

enum CommitProblem {
    Invalid(Vec<InvalidParam>),
    Stale(InvalidParam),
    Forbidden,
}

/// A commit's `type` or `schema` names a type exactly, or is a URL ending in its name.
fn type_matches(type_name: &str, declared: &str) -> bool {
    declared == type_name || declared.ends_with(&format!("/{type_name}"))
}

/// Order of two sort values: numbers as numbers, the rest as text (ISO dates sort
/// right that way); an empty value comes last, also when descending.
fn cmp_sort(a: &Option<Value>, b: &Option<Value>, desc: bool) -> std::cmp::Ordering {
    use std::cmp::Ordering::*;
    let key = |v: &Value| match v {
        Value::Null => None,
        Value::Number(n) => Some((0, n.as_f64().unwrap_or(0.0), String::new())),
        Value::String(s) => Some((1, 0.0, s.clone())),
        other => Some((1, 0.0, other.to_string())),
    };
    match (a.as_ref().and_then(key), b.as_ref().and_then(key)) {
        (None, None) => Equal,
        (None, _) => Greater,
        (_, None) => Less,
        (Some(x), Some(y)) => {
            let o =
                x.0.cmp(&y.0)
                    .then(x.1.partial_cmp(&y.1).unwrap_or(Equal))
                    .then(x.2.cmp(&y.2));
            if desc {
                o.reverse()
            } else {
                o
            }
        }
    }
}

fn subject_cursor(results: &[Value]) -> String {
    results
        .last()
        .and_then(|r| r["_meta"]["subject"].as_str())
        .unwrap_or("")
        .to_string()
}
