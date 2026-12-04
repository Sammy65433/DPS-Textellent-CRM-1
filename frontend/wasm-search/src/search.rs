//! Contact search and relevance ranking.
//!
//! `search_contacts` returns matching indices in input order (the original
//! behavior). `rank_contacts` returns the *same* set ordered best-match-first,
//! so callers get ranking for free without a second scan.

use crate::util::{as_text, parse_array, text};
use serde_json::Value;

/// Field weights, strongest first. Only the relative ordering matters for
/// correctness; the absolute numbers just need to keep a name hit above a
/// notes hit.
const W_NAME: i32 = 6;
const W_EMAIL: i32 = 4;
const W_PHONE: i32 = 3;
const W_TAGS: i32 = 2;
const W_NOTES: i32 = 1;

/// Match quality: whole-field equality beats a prefix beat a substring.
const Q_EXACT: i32 = 10;
const Q_PREFIX: i32 = 6;
const Q_CONTAINS: i32 = 3;

fn quality(field: &str, q: &str) -> i32 {
    if field == q {
        Q_EXACT
    } else if field.starts_with(q) {
        Q_PREFIX
    } else if field.contains(q) {
        Q_CONTAINS
    } else {
        0
    }
}

/// Relevance score for one contact. `0` means "no match", which is exactly the
/// membership test used by [`search_contacts`] — so the two functions can never
/// disagree about *which* contacts match, only about their order.
pub fn score_contact(c: &Value, q: &str) -> i32 {
    let full_name = format!(
        "{} {}",
        as_text(c.get("firstName")),
        as_text(c.get("lastName"))
    )
    .to_lowercase();

    let mut score = 0;
    score += W_NAME * quality(&full_name, q);
    score += W_EMAIL * quality(&text(c, "email"), q);
    score += W_PHONE * quality(&text(c, "phone"), q);
    score += W_TAGS * quality(&text(c, "tags"), q);
    score += W_NOTES * quality(&text(c, "notes"), q);
    score
}

/// Indices whose name, phone, email, tags, or notes contain `query`
/// (case-insensitive), in input order.
///
/// An empty/whitespace query returns every index — matching the JS behavior
/// this replaces, so callers can skip the `!search ||` short-circuit.
pub fn search_indices(query: &str, contacts_json: &str) -> Vec<usize> {
    let contacts = parse_array(contacts_json);
    let q = query.trim().to_lowercase();

    if q.is_empty() {
        return (0..contacts.len()).collect();
    }

    contacts
        .iter()
        .enumerate()
        .filter(|(_, c)| score_contact(c, &q) > 0)
        .map(|(i, _)| i)
        .collect()
}

/// The same matches as [`search_indices`], ordered best-match-first.
///
/// Ties break on original index so the order is stable and deterministic.
pub fn rank_indices(query: &str, contacts_json: &str) -> Vec<usize> {
    let contacts = parse_array(contacts_json);
    let q = query.trim().to_lowercase();

    if q.is_empty() {
        return (0..contacts.len()).collect();
    }

    let mut scored: Vec<(usize, i32)> = contacts
        .iter()
        .enumerate()
        .map(|(i, c)| (i, score_contact(c, &q)))
        .filter(|&(_, s)| s > 0)
        .collect();

    // Highest score first; original index breaks ties (stable + deterministic).
    scored.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    scored.into_iter().map(|(i, _)| i).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const CONTACTS: &str = r#"[
        {"firstName":"John","lastName":"Doe","phone":"555-1234","email":"john@d.com","tags":"lead,vip","notes":"prefers email"},
        {"firstName":"Jane","lastName":"Roe","phone":"555-9999","email":"jane@d.com","tags":"","notes":"owes docs"},
        {"firstName":"Sam","lastName":"Smith","phone":"201-5555","email":"sam@d.com","tags":"client","notes":""},
        {"firstName":"Alicia","lastName":"Vega","phone":"","email":"alicia@d.com","tags":"lead","notes":"new"}
    ]"#;

    #[test]
    fn search_matches_name_case_insensitive() {
        assert_eq!(search_indices("JOHN", CONTACTS), vec![0]);
        assert_eq!(search_indices("roe", CONTACTS), vec![1]);
        assert_eq!(search_indices("9999", CONTACTS), vec![1]);
        assert_eq!(search_indices("", CONTACTS), vec![0, 1, 2, 3]);
        assert_eq!(search_indices("   ", CONTACTS), vec![0, 1, 2, 3]);
        assert_eq!(search_indices("zzz", CONTACTS), Vec::<usize>::new());
    }

    #[test]
    fn ranking_returns_the_same_set_as_search() {
        for q in ["", "john", "doe", "555", "@d.com", "lead", "new", "zzz", "sam smith"] {
            let mut a = search_indices(q, CONTACTS);
            let mut b = rank_indices(q, CONTACTS);
            a.sort_unstable();
            b.sort_unstable();
            assert_eq!(a, b, "membership must match for query {q:?}");
        }
    }

    #[test]
    fn ranking_puts_the_best_match_first() {
        // "sam" matches Sam Smith by first name (strong) and would also match a
        // weaker field on another contact.
        let contacts = json!([
            {"firstName":"Rosa","lastName":"Samson","phone":"1","email":"r@x.com","tags":"","notes":"samuel is a friend named sam"},
            {"firstName":"Sam","lastName":"Smith","phone":"2","email":"s@x.com","tags":"","notes":""},
            {"firstName":"Zed","lastName":"Zulu","phone":"3","email":"sam@x.com","tags":"","notes":""}
        ])
        .to_string();

        let ranked = rank_indices("sam", &contacts);
        assert_eq!(ranked[0], 1, "exact-ish name match should rank first: {ranked:?}");
        // All three matched, so membership is preserved.
        let mut sorted = ranked.clone();
        sorted.sort_unstable();
        assert_eq!(sorted, vec![0, 1, 2]);
    }

    #[test]
    fn ranking_is_stable_on_ties() {
        let contacts = json!([
            {"firstName":"Ann","lastName":"Alpha","phone":"1","email":"","tags":"","notes":""},
            {"firstName":"Amy","lastName":"Apple","phone":"2","email":"","tags":"","notes":""}
        ])
        .to_string();
        // Both score identically on every field, so original order wins.
        assert_eq!(rank_indices("a", &contacts), vec![0, 1]);
    }

    #[test]
    fn empty_query_returns_all_in_order() {
        assert_eq!(rank_indices("", CONTACTS), vec![0, 1, 2, 3]);
    }

    #[test]
    fn malformed_json_is_empty_not_a_panic() {
        assert!(search_indices("x", "not json").is_empty());
        assert!(rank_indices("x", "not json").is_empty());
        assert!(search_indices("x", "{}").is_empty());
    }
}
