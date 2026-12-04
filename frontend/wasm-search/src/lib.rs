//! Rust/WASM compute core for the DPS CRM.
//!
//! Pure CPU work only — no I/O. This is exactly where WASM beats JS: string
//! scanning, sorting, and aggregation over large arrays, off the main thread's
//! critical path.
//!
//! Public entry points (all `#[wasm_bindgen]`, all returning JSON strings):
//!   - `search_contacts` / `rank_contacts`  — contact search + relevance order
//!   - `parse_csv`                          — RFC-4180 CSV parsing
//!   - `compute_dashboard_stats`            — dashboard aggregation
//!   - `compute_analytics`                 — analytics KPIs and chart rows
//!   - `generate_slots`                     — booking availability (mirrors server)
//!   - `filter_conversations`               — Messages page filtering
//!   - `compute_drip_preview`               — drip campaign send schedule
//!
//! Every port keeps a conformance test against the JS/Node code it replaces so
//! the two implementations cannot silently drift apart.

pub mod analytics;
pub mod booking;
pub mod csv;
pub mod dashboard;
pub mod dates;
pub mod drip;
pub mod conversations;
pub mod search;
pub mod util;

use wasm_bindgen::prelude::*;

fn ok(v: serde_json::Value) -> String {
    util::to_json(&v)
}

/// Wrap a list of indices as a JSON array of numbers.
fn indices(v: Vec<usize>) -> serde_json::Value {
    serde_json::Value::Array(v.into_iter().map(serde_json::Value::from).collect())
}

/// Indices of contacts matching `query`, in input order.
#[wasm_bindgen]
pub fn search_contacts(query: &str, contacts_json: &str) -> String {
    ok(indices(search::search_indices(query, contacts_json)))
}

/// The same matches as `search_contacts`, ordered best-match-first.
#[wasm_bindgen]
pub fn rank_contacts(query: &str, contacts_json: &str) -> String {
    ok(indices(search::rank_indices(query, contacts_json)))
}

/// Parse CSV text into `{ headers: string[], rows: string[][], count: number }`.
#[wasm_bindgen]
pub fn parse_csv(csv_text: &str) -> String {
    csv::parse_csv(csv_text)
}

/// Aggregate everything the dashboard renders into one JSON object.
#[allow(clippy::too_many_arguments)]
#[wasm_bindgen]
pub fn compute_dashboard_stats(
    contacts_json: &str,
    messages_json: &str,
    campaigns_json: &str,
    emails_json: &str,
    appointments_json: &str,
    today_key: &str,
    now_ms: f64,
    tz_offset_min: f64,
) -> String {
    ok(dashboard::compute(
        contacts_json,
        messages_json,
        campaigns_json,
        emails_json,
        appointments_json,
        today_key,
        now_ms as i64,
        tz_offset_min as i64,
    ))
}

/// Analytics KPIs, chart rows, and metric tiles in one JSON object.
#[allow(clippy::too_many_arguments)]
#[wasm_bindgen]
pub fn compute_analytics(
    contacts_json: &str,
    campaigns_json: &str,
    appointments_json: &str,
    messages_json: &str,
    emails_json: &str,
    templates_json: &str,
    start_ms: f64,
    end_ms: f64,
    tz_offset_min: f64,
) -> String {
    ok(analytics::compute(
        contacts_json,
        campaigns_json,
        appointments_json,
        messages_json,
        emails_json,
        templates_json,
        start_ms as i64,
        end_ms as i64,
        tz_offset_min as i64,
    ))
}

/// Bookable slot strings for a date — mirrors the DPS backend exactly.
#[wasm_bindgen]
pub fn generate_slots(date: &str, bookings_json: &str, today_key: &str) -> String {
    ok(indices_strings(booking::generate_slots(
        date,
        bookings_json,
        today_key,
    )))
}

/// Wrap a list of slot strings as a JSON array of strings.
fn indices_strings(v: Vec<String>) -> serde_json::Value {
    serde_json::Value::Array(v.into_iter().map(serde_json::Value::from).collect())
}

/// Contact indices matching a search + message filter, in input order.
#[wasm_bindgen]
pub fn filter_conversations(
    contacts_json: &str,
    messages_json: &str,
    search: &str,
    filter: &str,
) -> String {
    ok(indices(conversations::filter_indices(
        contacts_json,
        messages_json,
        search,
        filter,
    )))
}

/// Per-step drip send timestamps (epoch ms) for a given enrollment time.
#[wasm_bindgen]
pub fn compute_drip_preview(steps_json: &str, enrolled_at_ms: f64) -> String {
    ok(serde_json::Value::Array(
        drip::preview(steps_json, enrolled_at_ms as i64),
    ))
}
