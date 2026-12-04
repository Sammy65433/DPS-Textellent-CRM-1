//! Small shared helpers for reading JSON values out of the contact-shaped
//! objects the CRM passes across the WASM boundary.

use serde_json::Value;

/// Coerce any JSON value into a searchable lowercase-friendly string.
/// Handles strings, numbers, booleans, and arrays (e.g. tags as a list).
pub fn as_text(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Array(a)) => a
            .iter()
            .map(|x| match x {
                Value::String(s) => s.clone(),
                other => other.to_string(),
            })
            .collect::<Vec<_>>()
            .join(","),
        _ => String::new(),
    }
}

/// Lowercased value of `key`, or an empty string.
pub fn text(v: &Value, key: &str) -> String {
    as_text(v.get(key)).to_lowercase()
}

/// Value of `key` with original casing preserved.
///
/// Use this for fields parsed with exact casing (e.g. `appointment_time`
/// `"10:00 AM"`) — lowercasing them would break the parser.
pub fn raw(v: &Value, key: &str) -> String {
    as_text(v.get(key))
}

/// Read `key` as a JSON array (empty slice when absent or not an array).
pub fn array<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    match v.get(key) {
        Some(Value::Array(a)) => a.as_slice(),
        _ => &[],
    }
}

/// Parse a JSON document into a `Vec<Value>`, tolerating bad input by
/// returning an empty vec (callers then produce an empty result rather than
/// throwing across the WASM boundary).
pub fn parse_array(json: &str) -> Vec<Value> {
    match serde_json::from_str::<Value>(json) {
        Ok(Value::Array(a)) => a,
        _ => Vec::new(),
    }
}

/// Parse a JSON document into a `Value`, tolerating bad input.
pub fn parse_value(json: &str) -> Value {
    serde_json::from_str::<Value>(json).unwrap_or(Value::Null)
}

/// Serialize back to a string, never failing (falls back to `[]`/`null`).
pub fn to_json(v: &Value) -> String {
    serde_json::to_string(v).unwrap_or_else(|_| "null".to_string())
}
