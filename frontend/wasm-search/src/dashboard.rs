//! Dashboard aggregation.
//!
//! Replaces the ~20 `filter`/`sort`/`slice` passes that `DashboardPage` used to
//! run on every render with a single call. Every input is passed explicitly
//! (including `today_key` and `now_ms`) so the function is pure and testable.

use crate::dates::{civil_from_days, date_key, days_from_civil, parse_date_key, value_to_ms, weekday};
use crate::util::{parse_array, raw, text, to_json};
use serde_json::{json, Value};

const ACTIVE_STATUSES: [&str; 2] = ["booked", "confirmed"];

fn is_active(v: &Value) -> bool {
    ACTIVE_STATUSES.contains(&text(v, "status").as_str())
}

/// Sort newest-first by `createdAt`, keeping the original order for ties and
/// pushing unparseable timestamps last (mirrors JS `sort`, which is stable and
/// treats a `NaN` delta as "keep in place").
fn sort_newest_first(items: &mut Vec<Value>, tz_offset_min: i64) {
    items.sort_by(|a, b| {
        let ka = value_to_ms(a.get("createdAt"), tz_offset_min);
        let kb = value_to_ms(b.get("createdAt"), tz_offset_min);
        kb.cmp(&ka)
    });
}

/// The seven `YYYY-MM-DD` keys of the week containing `today_key`,
/// Sunday-first (matching `date.getDay()` usage in the page).
pub fn week_keys(today_key: &str) -> Vec<String> {
    let Some((y, m, d)) = parse_date_key(today_key) else {
        return Vec::new();
    };
    let today = days_from_civil(y, m, d);
    let start = today - i64::from(weekday(today));
    (0..7)
        .map(|i| {
            let (yy, mm, dd) = civil_from_days(start + i);
            date_key(yy, mm, dd)
        })
        .collect()
}

/// Compute every derived value the dashboard renders, in one pass.
#[allow(clippy::too_many_arguments)]
pub fn compute(
    contacts_json: &str,
    messages_json: &str,
    campaigns_json: &str,
    emails_json: &str,
    appointments_json: &str,
    today_key: &str,
    now_ms: i64,
    tz_offset_min: i64,
) -> Value {
    let contacts = parse_array(contacts_json);
    let mut messages = parse_array(messages_json);
    let campaigns = parse_array(campaigns_json);
    let mut emails = parse_array(emails_json);
    let appointments = parse_array(appointments_json);

    sort_newest_first(&mut messages, tz_offset_min);
    sort_newest_first(&mut emails, tz_offset_min);

    let recent_messages: Vec<Value> = messages.into_iter().take(5).collect();
    let recent_emails: Vec<Value> = emails.into_iter().take(5).collect();

    let contacts_missing_email = contacts
        .iter()
        .filter(|c| text(c, "email").is_empty())
        .count();

    let draft_campaigns = campaigns
        .iter()
        .filter(|c| text(c, "status") == "draft")
        .count();

    // New signups: tagged "DPS Client" and created within the last 7 days.
    let cutoff = now_ms - 7 * 24 * 60 * 60 * 1000;
    let new_signups = contacts
        .iter()
        .filter(|c| {
            let tags = c
                .get("tags")
                .map(|v| match v {
                    Value::String(s) => s.clone(),
                    other => other.to_string(),
                })
                .unwrap_or_default();
            if !tags.contains("DPS Client") {
                return false;
            }
            match value_to_ms(c.get("createdAt"), tz_offset_min) {
                Some(ms) => ms >= cutoff,
                None => false,
            }
        })
        .count();

    let todays: Vec<Value> = appointments
        .iter()
        .filter(|a| text(a, "appointment_date") == today_key && is_active(a))
        .cloned()
        .collect();

    let keys = week_keys(today_key);
    let mut week: Vec<Value> = appointments
        .iter()
        .filter(|a| {
            keys.contains(&text(a, "appointment_date")) && is_active(a)
        })
        .cloned()
        .collect();

    // Day-of-week order, then time. NOTE: the JS this replaces used
    // `String.localeCompare` on times, which sorts lexicographically and put
    // "10:00 AM" before "8:15 AM". Sorting by actual minutes fixes that.
    week.sort_by(|a, b| {
        let da = keys.iter().position(|k| *k == text(a, "appointment_date"));
        let db = keys.iter().position(|k| *k == text(b, "appointment_date"));
        da.cmp(&db).then_with(|| {
            // Raw (not lowercased): to_minutes requires "AM"/"PM" casing.
            let ta = crate::dates::to_minutes(&raw(a, "appointment_time"));
            let tb = crate::dates::to_minutes(&raw(b, "appointment_time"));
            ta.cmp(&tb)
                .then_with(|| raw(a, "appointment_time").cmp(&raw(b, "appointment_time")))
        })
    });

    json!({
        "recentMessages": recent_messages,
        "recentEmails": recent_emails,
        "contactsMissingEmail": contacts_missing_email,
        "draftCampaigns": draft_campaigns,
        "newSignups": new_signups,
        "todaysAppointments": todays,
        "weekKeys": keys,
        "weekAppointments": week,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dates::locale_date_key;

    const TZ: i64 = 300; // EST

    fn c(createdAt: &str) -> Value {
        json!({"_id": createdAt, "firstName": "F", "lastName": "L", "createdAt": createdAt})
    }

    #[test]
    fn week_keys_are_sunday_first_and_seven_long() {
        // 2026-12-03 is a Thursday, so the week starts Sunday 2026-11-29.
        let keys = week_keys("2026-12-03");
        assert_eq!(keys.len(), 7);
        assert_eq!(keys[0], "2026-11-29");
        assert_eq!(keys[6], "2026-12-05");
        assert_eq!(keys[3], "2026-12-02");
    }

    #[test]
    fn week_keys_rejects_garbage() {
        assert!(week_keys("nope").is_empty());
        assert!(week_keys("").is_empty());
    }

    #[test]
    fn counts_missing_email_and_drafts() {
        let contacts = json!([
            {"email": "", "tags": ""},
            {"email": "a@b.c", "tags": ""},
            {"email": null, "tags": ""}
        ])
        .to_string();
        let campaigns = json!([
            {"status": "draft"},
            {"status": "sent"},
            {"status": "draft"}
        ])
        .to_string();

        let out = compute(&contacts, "[]", &campaigns, "[]", "[]", "2026-12-03", 0, TZ);
        assert_eq!(out["contactsMissingEmail"], 2);
        assert_eq!(out["draftCampaigns"], 2);
    }

    #[test]
    fn counts_new_signups_within_seven_days() {
        // 2026-12-03T12:00:00Z
        let now = 1_796_299_200_000_i64;
        let recent = "2026-12-01T12:00:00.000Z";
        let old = "2026-10-01T12:00:00.000Z";
        let contacts = json!([
            {"tags": "DPS Client", "createdAt": recent},
            {"tags": "DPS Client", "createdAt": old},
            {"tags": "lead", "createdAt": recent}
        ])
        .to_string();

        let out = compute(&contacts, "[]", "[]", "[]", "[]", "2026-12-03", now, TZ);
        // Only the first contact qualifies: right tag AND within 7 days.
        assert_eq!(out["newSignups"], 1);
    }

    #[test]
    fn recent_messages_are_newest_first_and_capped_at_five() {
        let messages = json!([
            {"createdAt": "2026-12-01T00:00:00.000Z", "body": "old"},
            {"createdAt": "2026-12-03T00:00:00.000Z", "body": "newest"},
            {"createdAt": "2026-12-02T00:00:00.000Z", "body": "mid"},
            {"createdAt": "2026-11-30T00:00:00.000Z", "body": "d4"},
            {"createdAt": "2026-11-29T00:00:00.000Z", "body": "d5"},
            {"createdAt": "2026-11-28T00:00:00.000Z", "body": "d6"},
            {"createdAt": "2026-11-27T00:00:00.000Z", "body": "d7"}
        ])
        .to_string();

        let out = compute("[]", &messages, "[]", "[]", "[]", "2026-12-03", 0, TZ);
        let recent = out["recentMessages"].as_array().unwrap();
        assert_eq!(recent.len(), 5);
        assert_eq!(recent[0]["body"], "newest");
        assert_eq!(recent[1]["body"], "mid");
        assert_eq!(recent[2]["body"], "old");
        assert_eq!(recent[4]["body"], "d5");
    }

    #[test]
    fn today_and_week_filter_to_active_statuses_only() {
        let appts = json!([
            {"appointment_date": "2026-12-03", "appointment_time": "9:00 AM", "status": "booked", "id": "a"},
            {"appointment_date": "2026-12-03", "appointment_time": "10:00 AM", "status": "cancelled", "id": "b"},
            {"appointment_date": "2026-12-04", "appointment_time": "8:00 AM", "status": "confirmed", "id": "c"},
            {"appointment_date": "2026-12-20", "appointment_time": "9:00 AM", "status": "booked", "id": "d"}
        ])
        .to_string();

        let out = compute("[]", "[]", "[]", "[]", &appts, "2026-12-03", 0, TZ);

        let today = out["todaysAppointments"].as_array().unwrap();
        assert_eq!(today.len(), 1);
        assert_eq!(today[0]["id"], "a");

        let week = out["weekAppointments"].as_array().unwrap();
        // 12/03 and 12/04 are in the week; 12/20 is not; cancelled is excluded.
        assert_eq!(week.len(), 2);
        assert_eq!(week[0]["id"], "a");
        assert_eq!(week[1]["id"], "c");
    }

    #[test]
    fn week_appointments_are_sorted_chronologically_not_lexicographically() {
        // The JS this replaces sorted times with localeCompare, which put
        // "10:00 AM" before "8:15 AM". This asserts the fixed behaviour.
        let appts = json!([
            {"appointment_date": "2026-12-03", "appointment_time": "10:00 AM", "status": "booked", "id": "ten"},
            {"appointment_date": "2026-12-03", "appointment_time": "8:15 AM", "status": "booked", "id": "eight"},
            {"appointment_date": "2026-12-03", "appointment_time": "9:00 AM", "status": "booked", "id": "nine"},
            {"appointment_date": "2026-12-02", "appointment_time": "4:00 PM", "status": "booked", "id": "prevday"}
        ])
        .to_string();

        let out = compute("[]", "[]", "[]", "[]", &appts, "2026-12-03", 0, TZ);
        let ids: Vec<&str> = out["weekAppointments"]
            .as_array()
            .unwrap()
            .iter()
            .map(|a| a["id"].as_str().unwrap())
            .collect();
        assert_eq!(ids, vec!["prevday", "eight", "nine", "ten"]);
    }

    #[test]
    fn locale_date_key_is_available_for_analytics() {
        // Guard the helper analytics depends on.
        assert_eq!(locale_date_key(1_796_274_000_000, TZ), "12/3/2026");
    }

    #[test]
    fn malformed_json_yields_empty_results_not_a_panic() {
        let out = compute("junk", "junk", "junk", "junk", "junk", "2026-12-03", 0, TZ);
        assert_eq!(out["contactsMissingEmail"], 0);
        assert_eq!(out["newSignups"], 0);
        assert_eq!(out["todaysAppointments"].as_array().unwrap().len(), 0);
        assert_eq!(out["weekAppointments"].as_array().unwrap().len(), 0);
    }

    #[test]
    fn output_serializes() {
        let out = compute("[]", "[]", "[]", "[]", "[]", "2026-12-03", 0, TZ);
        assert!(to_json(&out).contains("weekKeys"));
    }
}
