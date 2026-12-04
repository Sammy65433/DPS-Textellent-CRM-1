//! RFC-4180 CSV parsing.
//!
//! Moved out of `lib.rs` so the module reads as one concern per file. The
//! parser handles quoted fields, escaped quotes (`""`), and commas/newlines
//! inside quotes.

use serde_json::json;

/// Parse CSV text into `{ headers: string[], rows: string[][], count: number }`.
/// `count` is the number of data rows (excluding the header and blank rows).
pub fn parse_csv(csv_text: &str) -> String {
    let rows = parse_rows(csv_text);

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

    json!({ "headers": headers, "rows": body, "count": count }).to_string()
}

/// RFC-4180-ish CSV parser: handles quoted fields, escaped quotes (""), and
/// commas/newlines inside quotes. Returns rows of fields.
fn parse_rows(input: &str) -> Vec<Vec<String>> {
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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    #[test]
    fn csv_parses_quotes_and_crlf() {
        let csv = "firstName,lastName,notes\r\nJane,\"Roe, Jr.\",\"He said \"\"hi\"\"\"\r\n,,\r\n";
        let out = parse_csv(csv);
        let v: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(
            v["headers"],
            serde_json::json!(["firstName", "lastName", "notes"])
        );
        assert_eq!(v["count"], 1);
        assert_eq!(v["rows"][0], serde_json::json!(["Jane", "Roe, Jr.", "He said \"hi\""]));
    }

    #[test]
    fn empty_input_is_empty_result() {
        let v: Value = serde_json::from_str(&parse_csv("")).unwrap();
        assert_eq!(v["count"], 0);
        assert_eq!(v["headers"], serde_json::json!([]));
    }

    #[test]
    fn blank_data_rows_are_skipped() {
        let csv = "phone\n\n555-1234\n\n\n";
        let v: Value = serde_json::from_str(&parse_csv(csv)).unwrap();
        assert_eq!(v["count"], 1);
    }

    #[test]
    fn newline_inside_quoted_field_is_preserved() {
        let csv = "notes\n\"line1\nline2\"\n";
        let v: Value = serde_json::from_str(&parse_csv(csv)).unwrap();
        assert_eq!(v["count"], 1);
        assert_eq!(v["rows"][0][0], "line1\nline2");
    }

    #[test]
    fn trailing_row_without_newline_is_kept() {
        let csv = "phone\n555-1234";
        let v: Value = serde_json::from_str(&parse_csv(csv)).unwrap();
        assert_eq!(v["count"], 1);
    }
}
