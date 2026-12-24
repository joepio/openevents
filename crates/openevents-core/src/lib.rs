//! OpenEvents core: an event register with projections, profiles and CQL2 rules.
//!
//! See the design in `docs/` at the repository root.

pub mod bijlage;
pub mod cql2;
pub mod kv;
pub mod profile;
pub mod register;
pub mod tekst;

pub use register::{
    Actor, EventFilter, Include, InvalidParam, QueryRequest, Register, RegisterError,
    SearchRequest, SortKey, StoredEvent, SubmitOk,
};
