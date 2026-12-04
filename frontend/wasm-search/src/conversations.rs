//! Messages-page conversation filtering.
//!
//! The JS this replaces did `contacts.filter(c => messages.some(...))` — an
//! O(contacts x messages) scan with a closure per pair, re-run on every
//! keystroke. This does the same work with one pass over the message list.

use crate::util::{parse_array, text};
use serde_json::Value;

/// Which contacts appear in the conversation list.
///
/// Mirrors `MessagesPage` exactly: a contact matches the search on name or
/// phone, and the `unread` / `incoming` / `unanswered` filters all collapse to
/// "has at least one message" (the page labels that as an approximation).
pub fn filter_indices(contacts_json: &str, messages_json: &str, search: &str, filter: &str) -> Vec<usize> {
    let contacts = parse_array(contacts_json);
    let messages = parse_array(messages_json);

    let q = search.trim().to_lowercase();
    let needs_messages = matches!(filter, "unread" | "incoming" | "unanswered");

    // One pass: record which contacts have any message.
    let mut has_message = vec![false; contacts.len()];
    if needs_messages {
        for m in &messages {
            let cid = match m.get("contactId") {
                // Populated: { _id: ... } — mirrors `m.contactId?._id || m.contactId`
                Some(Value::Object(o)) => o
                    .get("_id")
                    .or_else(|| o.get("id"))
                    .map(|v| v.as_str().unwrap_or_default().to_string()),
                Some(Value::String(s)) => Some(s.clone()),
                _ => None,
            };
            let Some(cid) = cid else { continue };
            if let Some(pos) = contacts.iter().position(|c| {
                c.get("_id")
                    .map(|v| v.as_str().unwrap_or_default())
                    .map(|s| s == cid)
                    .unwrap_or(false)
                    || c
                        .get("id")
                        .map(|v| v.as_str().unwrap_or_default())
                        .map(|s| s == cid)
                        .unwrap_or(false)
            }) {
                has_message[pos] = true;
            }
        }
    }

    contacts
        .iter()
        .enumerate()
        .filter(|(i, c)| {
            let name = format!(
                "{} {}",
                c.get("firstName").and_then(|v| v.as_str()).unwrap_or(""),
                c.get("lastName").and_then(|v| v.as_str()).unwrap_or("")
            )
            .to_lowercase();
            let phone = text(c, "phone");
            let matches = q.is_empty() || name.contains(&q) || phone.contains(&q);
            if !matches {
                return false;
            }
            if needs_messages {
                return has_message[*i];
            }
            true
        })
        .map(|(i, _)| i)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn contacts() -> String {
        json!([
            {"_id": "c1", "firstName": "Ada", "lastName": "Lovelace", "phone": "555-0001"},
            {"_id": "c2", "firstName": "Alan", "lastName": "Turing", "phone": "555-0002"},
            {"_id": "c3", "firstName": "Grace", "lastName": "Hopper", "phone": "555-0003"}
        ])
        .to_string()
    }

    #[test]
    fn empty_search_returns_everyone_for_the_all_filter() {
        assert_eq!(filter_indices(&contacts(), "[]", "", "all"), vec![0, 1, 2]);
    }

    #[test]
    fn search_matches_name_and_phone() {
        assert_eq!(filter_indices(&contacts(), "[]", "ada", "all"), vec![0]);
        assert_eq!(filter_indices(&contacts(), "[]", "555-0002", "all"), vec![1]);
        assert_eq!(filter_indices(&contacts(), "[]", "hopper", "all"), vec![2]);
        assert_eq!(filter_indices(&contacts(), "[]", "nobody", "all"), Vec::<usize>::new());
    }

    #[test]
    fn message_filters_require_at_least_one_message() {
        let messages = json!([
            {"contactId": "c1"},
            {"contactId": {"_id": "c3"}}
        ])
        .to_string();

        // "all" ignores messages entirely.
        assert_eq!(filter_indices(&contacts(), &messages, "", "all"), vec![0, 1, 2]);
        // The three message filters collapse to "has a message".
        for f in ["unread", "incoming", "unanswered"] {
            assert_eq!(
                filter_indices(&contacts(), &messages, "", f),
                vec![0, 2],
                "filter {f} should keep c1 and c3"
            );
        }
        // Combined with a search term.
        assert_eq!(filter_indices(&contacts(), &messages, "alan", "unread"), Vec::<usize>::new());
        assert_eq!(filter_indices(&contacts(), &messages, "grace", "unread"), vec![2]);
    }

    #[test]
    fn matches_the_js_membership_for_populated_and_bare_contact_ids() {
        let messages = json!([{"contactId": {"_id": "c2"}}, {"contactId": "c1"}]).to_string();
        assert_eq!(filter_indices(&contacts(), &messages, "", "incoming"), vec![0, 1]);
    }

    #[test]
    fn malformed_json_is_empty_not_a_panic() {
        assert!(filter_indices("junk", "junk", "", "all").is_empty());
        assert!(filter_indices("{}", "{}", "", "all").is_empty());
    }
}
