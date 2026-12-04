//! Analytics aggregation.
//!
//! Mirrors the derived values `AnalyticsPage` computed inline on every render:
//! KPI counts, the four chart row sets, and the metric tiles.
//!
//! Two deliberate choices worth knowing about:
//!
//! * Date-range membership for appointments is done as a `YYYY-MM-DD` string
//!   comparison rather than `new Date(\`${date}T00:00:00\`)`. Both are
//!   equivalent, but the string form has no timezone ambiguity.
//! * Count maps preserve first-seen insertion order (like JS objects), so
//!   ties in a `sort by count desc` break the same way they did in JS.

use crate::dates::{epoch_to_date_key, locale_date_key, parse_date_key, value_to_ms};
use crate::util::{parse_array, text};
use serde_json::{json, Value};

const ACTIVE: [&str; 2] = ["booked", "confirmed"];

/// Count map that preserves first-seen key order.
#[derive(Default)]
struct CountMap {
    keys: Vec<String>,
    counts: Vec<i64>,
}

impl CountMap {
    fn bump(&mut self, key: &str) {
        match self.keys.iter().position(|k| k == key) {
            Some(i) => self.counts[i] += 1,
            None => {
                self.keys.push(key.to_string());
                self.counts.push(1);
            }
        }
    }

    fn entries(&self) -> Vec<(String, i64)> {
        self.keys
            .iter()
            .cloned()
            .zip(self.counts.iter().copied())
            .collect()
    }
}

fn is_sent(v: &Value) -> bool {
    text(v, "status") == "sent"
}

/// Compute every derived value the analytics page renders, in one pass.
#[allow(clippy::too_many_arguments)]
pub fn compute(
    contacts_json: &str,
    campaigns_json: &str,
    appointments_json: &str,
    messages_json: &str,
    emails_json: &str,
    templates_json: &str,
    start_ms: i64,
    end_ms: i64,
    tz_offset_min: i64,
) -> Value {
    let contacts = parse_array(contacts_json);
    let campaigns = parse_array(campaigns_json);
    let appointments = parse_array(appointments_json);
    let messages = parse_array(messages_json);
    let emails = parse_array(emails_json);
    let templates = parse_array(templates_json);

    // `withinRange` equivalent: epoch compare against the page's local-midnight
    // boundaries.
    let within = |ms: Option<i64>| ms.map(|m| m >= start_ms && m <= end_ms).unwrap_or(false);

    let contacts_added = contacts
        .iter()
        .filter(|c| within(value_to_ms(c.get("createdAt"), tz_offset_min)))
        .count() as i64;

    // sentAt is preferred; updatedAt only approximates the send date.
    let campaigns_sent = campaigns
        .iter()
        .filter(|c| {
            is_sent(c) && within(value_to_ms(c.get("sentAt").or_else(|| c.get("updatedAt")), tz_offset_min))
        })
        .count() as i64;

    // Appointment membership by civil date, derived from the same boundaries.
    let start_key = epoch_to_date_key(start_ms, tz_offset_min);
    let end_key = epoch_to_date_key(end_ms, tz_offset_min);
    let in_range: Vec<&Value> = appointments
        .iter()
        .filter(|a| {
            let d = text(a, "appointment_date");
            !d.is_empty() && d >= start_key && d <= end_key
        })
        .collect();

    let count_by = |status: &str| -> i64 {
        in_range
            .iter()
            .filter(|a| text(a, "status") == status)
            .count() as i64
    };
    let booked = count_by("booked");
    let confirmed = count_by("confirmed");
    let cancelled = count_by("cancelled");

    let mut by_day = CountMap::default();
    let mut by_service = CountMap::default();
    let mut by_preparer = CountMap::default();

    for a in &in_range {
        if !ACTIVE.contains(&text(a, "status").as_str()) {
            continue;
        }
        by_day.bump(&text(a, "appointment_date"));
        let service = a
            .get("service")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or("Other");
        by_service.bump(service);
        let preparer = a
            .get("tax_preparer")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or("Unassigned");
        by_preparer.bump(preparer);
    }

    // Day keys are fixed-width ISO, so lexicographic order is chronological.
    let mut booking_trend: Vec<Value> = by_day
        .entries()
        .into_iter()
        .map(|(day, count)| json!({ "day": day, "count": count }))
        .collect();
    booking_trend.sort_by(|a, b| text(a, "day").cmp(&text(b, "day")));

    // Stable sort by count desc — ties keep first-seen order, as in JS.
    let mut service_rows: Vec<Value> = by_service
        .entries()
        .into_iter()
        .map(|(service, count)| json!({ "service": service, "count": count }))
        .collect();
    service_rows.sort_by(|a, b| {
        b["count"]
            .as_i64()
            .unwrap_or(0)
            .cmp(&a["count"].as_i64().unwrap_or(0))
    });

    let mut preparer_rows: Vec<Value> = by_preparer
        .entries()
        .into_iter()
        .map(|(preparer, count)| json!({ "preparer": preparer, "count": count }))
        .collect();
    preparer_rows.sort_by(|a, b| {
        b["count"]
            .as_i64()
            .unwrap_or(0)
            .cmp(&a["count"].as_i64().unwrap_or(0))
    });

    let campaign_rows = json!([
        { "name": "Sent", "value": campaigns.iter().filter(|c| is_sent(c)).count() as i64 },
        { "name": "Scheduled", "value": campaigns.iter().filter(|c| text(c, "status") == "scheduled").count() as i64 },
        { "name": "Draft", "value": campaigns.iter().filter(|c| text(c, "status") == "draft").count() as i64 },
    ]);

    // SMS + Email activity, all time, bucketed by the browser's local day.
    // Order matters: messages are appended before emails, exactly like
    // `[...messages, ...emails]`.
    let mut activity = CountMap::default();
    let mut activity_dates: Vec<(i32, u32, u32)> = Vec::new();
    for item in messages.iter().chain(emails.iter()) {
        let Some(ms) = value_to_ms(item.get("createdAt"), tz_offset_min) else {
            continue;
        };
        let key = locale_date_key(ms, tz_offset_min);
        if let Some(pos) = activity.keys.iter().position(|k| *k == key) {
            activity.counts[pos] += 1;
        } else {
            // `new Date("M/D/YYYY")` parses as a local date in JS; sorting on
            // that is chronological, so keep the civil date for ordering.
            let parts: Vec<&str> = key.split('/').collect();
            if parts.len() == 3 {
                let (m, d, y) = (
                    parts[0].parse::<u32>().unwrap_or(0),
                    parts[1].parse::<u32>().unwrap_or(0),
                    parts[2].parse::<i32>().unwrap_or(0),
                );
                activity_dates.push((y, m, d));
            }
            activity.keys.push(key);
            activity.counts.push(1);
        }
    }
    let mut activity_rows: Vec<Value> = activity
        .entries()
        .into_iter()
        .enumerate()
        .map(|(i, (day, count))| {
            let (y, m, d) = activity_dates.get(i).copied().unwrap_or((0, 0, 0));
            json!({ "day": day, "count": count, "_y": y, "_m": m, "_d": d })
        })
        .collect();
    activity_rows.sort_by(|a, b| {
        let ka = (a["_y"].as_i64(), a["_m"].as_i64(), a["_d"].as_i64());
        let kb = (b["_y"].as_i64(), b["_m"].as_i64(), b["_d"].as_i64());
        ka.cmp(&kb)
    });
    // Strip the sort keys before handing back to the chart.
    let activity_rows: Vec<Value> = activity_rows
        .into_iter()
        .map(|mut r| {
            if let Value::Object(o) = &mut r {
                o.remove("_y");
                o.remove("_m");
                o.remove("_d");
            }
            r
        })
        .collect();

    let metrics = json!([
        ["Booked", booked, "teal"],
        ["Confirmed", confirmed, "blue"],
        ["Cancelled", cancelled, "rose"],
        ["Contacts Added", contacts_added, "violet"],
        ["Campaigns Sent", campaigns_sent, "amber"],
        ["SMS", messages.len() as i64, "cyan"],
        ["Emails", emails.len() as i64, "indigo"],
        ["Templates", templates.len() as i64, "green"],
    ]);

    json!({
        "contactsAdded": contacts_added,
        "campaignsSent": campaigns_sent,
        "booked": booked,
        "confirmed": confirmed,
        "cancelled": cancelled,
        "bookingTrend": booking_trend,
        "serviceRows": service_rows,
        "preparerRows": preparer_rows,
        "campaignRows": campaign_rows,
        "activityRows": activity_rows,
        "metrics": metrics,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const TZ: i64 = 300; // EST

    // 2026-12-01T00:00:00 local .. 2026-12-07T23:59:59.999 local
    fn range() -> (i64, i64) {
        let start = crate::dates::parse_iso_ms("2026-12-01T00:00:00", TZ).unwrap();
        let end = crate::dates::parse_iso_ms("2026-12-07T23:59:59.999", TZ).unwrap();
        (start, end)
    }

    #[test]
    fn counts_booked_confirmed_cancelled_within_range_only() {
        let (s, e) = range();
        let appts = json!([
            {"appointment_date": "2026-12-03", "status": "booked", "service": "Tax", "tax_preparer": "Pierre Polidor"},
            {"appointment_date": "2026-12-04", "status": "confirmed", "service": "Tax", "tax_preparer": "Pierre Polidor"},
            {"appointment_date": "2026-12-05", "status": "cancelled", "service": "Notary", "tax_preparer": "Dalia Pierre"},
            {"appointment_date": "2026-11-01", "status": "booked", "service": "Tax", "tax_preparer": "Pierre Polidor"}
        ])
        .to_string();

        let out = compute("[]", "[]", &appts, "[]", "[]", "[]", s, e, TZ);
        assert_eq!(out["booked"], 1, "the November booking is out of range");
        assert_eq!(out["confirmed"], 1);
        assert_eq!(out["cancelled"], 1);
    }

    #[test]
    fn trend_and_row_shapes_match_the_charts() {
        let (s, e) = range();
        let appts = json!([
            {"appointment_date": "2026-12-03", "status": "booked", "service": "Tax", "tax_preparer": "Pierre Polidor"},
            {"appointment_date": "2026-12-03", "status": "confirmed", "service": "Tax", "tax_preparer": "Dalia Pierre"},
            {"appointment_date": "2026-12-05", "status": "booked", "service": "", "tax_preparer": ""},
            {"appointment_date": "2026-12-06", "status": "cancelled", "service": "Notary", "tax_preparer": "X"}
        ])
        .to_string();

        let out = compute("[]", "[]", &appts, "[]", "[]", "[]", s, e, TZ);

        let trend = out["bookingTrend"].as_array().unwrap();
        assert_eq!(trend.len(), 2);
        assert_eq!(trend[0]["day"], "2026-12-03");
        assert_eq!(trend[0]["count"], 2);
        assert_eq!(trend[1]["day"], "2026-12-05");
        assert_eq!(trend[1]["count"], 1);

        // Empty service/preparer fall back to "Other"/"Unassigned".
        let services = out["serviceRows"].as_array().unwrap();
        assert_eq!(services[0]["service"], "Tax");
        assert_eq!(services[0]["count"], 2);
        assert!(services.iter().any(|s| s["service"] == "Other"));

        let preparers = out["preparerRows"].as_array().unwrap();
        assert!(preparers.iter().any(|p| p["preparer"] == "Unassigned"));
        // Cancelled appointment must not appear in by-service/by-preparer.
        assert!(!preparers.iter().any(|p| p["preparer"] == "X"));
    }

    #[test]
    fn ties_in_row_sorting_keep_first_seen_order() {
        let (s, e) = range();
        let appts = json!([
            {"appointment_date": "2026-12-03", "status": "booked", "service": "Alpha", "tax_preparer": "P1"},
            {"appointment_date": "2026-12-04", "status": "booked", "service": "Beta", "tax_preparer": "P2"},
            {"appointment_date": "2026-12-05", "status": "booked", "service": "Gamma", "tax_preparer": "P3"}
        ])
        .to_string();

        let out = compute("[]", "[]", &appts, "[]", "[]", "[]", s, e, TZ);
        let services: Vec<&str> = out["serviceRows"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v["service"].as_str().unwrap())
            .collect();
        assert_eq!(services, vec!["Alpha", "Beta", "Gamma"], "all tied at 1");
    }

    #[test]
    fn campaign_rows_are_always_in_fixed_order() {
        let (s, e) = range();
        let campaigns = json!([
            {"status": "draft"},
            {"status": "sent", "sentAt": "2026-12-02T12:00:00.000Z"},
            {"status": "scheduled"}
        ])
        .to_string();

        let out = compute("[]", &campaigns, "[]", "[]", "[]", "[]", s, e, TZ);
        let rows = out["campaignRows"].as_array().unwrap();
        assert_eq!(rows[0]["name"], "Sent");
        assert_eq!(rows[0]["value"], 1);
        assert_eq!(rows[1]["name"], "Scheduled");
        assert_eq!(rows[1]["value"], 1);
        assert_eq!(rows[2]["name"], "Draft");
        assert_eq!(rows[2]["value"], 1);
        assert_eq!(out["campaignsSent"], 1);
    }

    #[test]
    fn campaigns_sent_falls_back_to_updated_at() {
        let (s, e) = range();
        let campaigns = json!([
            {"status": "sent", "updatedAt": "2026-12-02T12:00:00.000Z"},
            {"status": "sent", "updatedAt": "2026-01-01T12:00:00.000Z"}
        ])
        .to_string();
        let out = compute("[]", &campaigns, "[]", "[]", "[]", "[]", s, e, TZ);
        assert_eq!(out["campaignsSent"], 1);
    }

    #[test]
    fn activity_buckets_messages_then_emails_by_local_day() {
        let (s, e) = range();
        let messages = json!([
            {"createdAt": "2026-12-02T15:00:00.000Z"},
            {"createdAt": "2026-12-02T16:00:00.000Z"}
        ])
        .to_string();
        let emails = json!([
            {"createdAt": "2026-12-03T15:00:00.000Z"},
            {"createdAt": "2026-12-02T17:00:00.000Z"}
        ])
        .to_string();

        let out = compute("[]", "[]", "[]", &messages, &emails, "[]", s, e, TZ);
        let rows = out["activityRows"].as_array().unwrap();

        // Sorted chronologically, not by insertion order.
        assert_eq!(rows[0]["day"], "12/2/2026");
        assert_eq!(rows[0]["count"], 3);
        assert_eq!(rows[1]["day"], "12/3/2026");
        assert_eq!(rows[1]["count"], 1);

        // No leftover sort keys leak to the chart.
        assert!(rows[0].get("_y").is_none());
    }

    #[test]
    fn metrics_tile_shape_is_stable() {
        let (s, e) = range();
        let out = compute("[]", "[]", "[]", "[]", "[]", "[]", s, e, TZ);
        let metrics = out["metrics"].as_array().unwrap();
        assert_eq!(metrics.len(), 8);
        assert_eq!(metrics[0], json!(["Booked", 0, "teal"]));
        assert_eq!(metrics[7], json!(["Templates", 0, "green"]));
    }

    #[test]
    fn malformed_json_does_not_panic() {
        let (s, e) = range();
        let out = compute("junk", "junk", "junk", "junk", "junk", "junk", s, e, TZ);
        assert_eq!(out["booked"], 0);
        assert_eq!(out["contactsAdded"], 0);
        assert_eq!(out["bookingTrend"].as_array().unwrap().len(), 0);
    }

    #[test]
    fn date_key_helper_rejects_nothing_on_valid_ranges() {
        let (s, e) = range();
        assert_eq!(epoch_to_date_key(s, TZ), "2026-12-01");
        assert_eq!(epoch_to_date_key(e, TZ), "2026-12-07");
        let _ = parse_date_key("2026-12-01").unwrap();
    }
}
