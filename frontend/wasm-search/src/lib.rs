//! Rust/WASM search core for the DPS CRM.
//!
//! Exposes two functions to JavaScript:
//!   - `search_contacts(query, contacts_json)` -> JSON array of matching indices
//!   - `parse_csv(csv_text)`                   -> JSON { headers, rows, count }
//!
//! Both are pure CPU work (no I/O), which is exactly where WASM beats JS:
//! string scanning over large contact lists and RFC-4180 CSV parsing.

use serde_json::Value;
use wasm_bindgen::prelude::*;

/// Coerce any JSON value into a searchable lowercase-friendly string.
/// Handles strings, numbers, booleans, and arrays (e.g. tags as a list).
fn as_text(v: Option<&Value>) -> String {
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

/// Search contacts and return a JSON array of indices (into the input array)
/// whose name, phone, email, tags, or notes contain `query` (case-insensitive).
///
/// An empty/whitespace query returns every index — matching the JS behavior
/// this replaces, so callers can skip the `!search ||` short-circuit.
#[wasm_bindgen]
pub fn search_contacts(query: &str, contacts_json: &str) -> String {
    let contacts: Vec<Value> = serde_json::from_str(contacts_json).unwrap_or_default();
    let q = query.trim().to_lowercase();

    if q.is_empty() {
        let all: Vec<usize> = (0..contacts.len()).collect();
        return serde_json::to_string(&all).unwrap_or_else(|_| "[]".to_string());
    }

    let mut matched: Vec<usize> = Vec::new();
    for (i, c) in contacts.iter().enumerate() {
        let full_name = format!(
            "{} {}",
            as_text(c.get("firstName")),
            as_text(c.get("lastName"))
        )
        .to_lowercase();

        let phone = as_text(c.get("phone")).to_lowercase();
        let email = as_text(c.get("email")).to_lowercase();
        let tags = as_text(c.get("tags")).to_lowercase();
        let notes = as_text(c.get("notes")).to_lowercase();

        if full_name.contains(&q)
            || phone.contains(&q)
            || email.contains(&q)
            || tags.contains(&q)
            || notes.contains(&q)
        {
            matched.push(i);
        }
    }

    serde_json::to_string(&matched).unwrap_or_else(|_| "[]".to_string())
}

/// RFC-4180-ish CSV parser: handles quoted fields, escaped quotes (""), and
/// commas/newlines inside quotes. Returns rows of fields.
fn parse_csv_rows(input: &str) -> Vec<Vec<String>> {
    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let mut field = String::new();
    let mut in_quotes = false;
    let mut chars = input.chars().peekable();

    while let Some(ch) = chars.next() {
        if in_quotes {
            if ch == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    field.push('"');
                } else {
                    in_quotes = false;
                }
            } else {
                field.push(ch);
            }
        } else {
            match ch {
                '"' => in_quotes = true,
                ',' => row.push(std::mem::take(&mut field)),
                '\n' => {
                    row.push(std::mem::take(&mut field));
                    rows.push(std::mem::take(&mut row));
                }
                '\r' => {
                    // CRLF (and lone CR): consume the LF if present.
                    if chars.peek() == Some(&'\n') {
                        chars.next();
                    }
                    row.push(std::mem::take(&mut field));
                    rows.push(std::mem::take(&mut row));
                }
                _ => field.push(ch),
            }
        }
    }

    // Flush the final row if the file doesn't end with a newline.
    if !field.is_empty() || !row.is_empty() {
        row.push(field);
        rows.push(row);
    }

    rows
}

/// Parse CSV text into `{ headers: string[], rows: string[][], count: number }`.
/// `count` is the number of data rows (excluding the header and blank rows).
#[wasm_bindgen]
pub fn parse_csv(csv_text: &str) -> String {
    let rows = parse_csv_rows(csv_text);

    if rows.is_empty() {
        return r#"{"headers":[],"rows":[],"count":0}"#.to_string();
    }

    let headers = rows[0].clone();
    let body: Vec<Vec<String>> = rows
        .iter()
        .skip(1)
        .filter(|r| r.iter().any(|f| !f.trim().is_empty()))
        .cloned()
        .collect();
    let count = body.len();

    serde_json::json!({ "headers": headers, "rows": body, "count": count }).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn search_matches_name_case_insensitive() {
        let contacts = r#"[
            {"firstName":"John","lastName":"Doe","phone":"555","email":"j@d.com","tags":"lead","notes":""},
            {"firstName":"Jane","lastName":"Roe","phone":"556","email":"k@d.com","tags":"","notes":"vip"}
        ]"#;
        let out = search_contacts("JOHN", contacts);
        assert_eq!(out, "[0]");
        let out = search_contacts("roe", contacts);
        assert_eq!(out, "[1]");
        let out = search_contacts("556", contacts);
        assert_eq!(out, "[1]");
        let out = search_contacts("", contacts);
        assert_eq!(out, "[0,1]");
        let out = search_contacts("zzz", contacts);
        assert_eq!(out, "[]");
    }

    #[test]
    fn csv_parses_quotes_and_crlf() {
        let csv = "firstName,lastName,notes\r\nJane,\"Roe, Jr.\",\"He said \"\"hi\"\"\"\r\n,,\r\n";
        let out = parse_csv(csv);
        let v: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(v["headers"], serde_json::json!(["firstName", "lastName", "notes"]));
        assert_eq!(v["count"], 1);
        assert_eq!(v["rows"][0], serde_json::json!(["Jane", "Roe, Jr.", "He said \"hi\""]));
    }
}
