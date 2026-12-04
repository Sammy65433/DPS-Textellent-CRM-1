//! Drip campaign send-schedule preview.
//!
//! Mirrors `dripCampaignsController.js`: enrollment schedules step 0 at
//! `now + steps[0].delayDays`, and each later step schedules itself from
//! whenever the previous step actually went out — so the offsets accumulate.

use crate::util::{as_text, parse_array};
use serde_json::{json, Value};

const DAY_MS: i64 = 86_400_000;

/// `delayDays` for a step, treating a missing/invalid value as `0`
/// (matching `drip.steps[i].delayDays || 0` in JS).
fn delay_days(step: &Value) -> i64 {
    step.get("delayDays")
        .and_then(|v| v.as_i64())
        .or_else(|| step.get("delayDays").and_then(|v| v.as_f64()).map(|f| f as i64))
        .unwrap_or(0)
        .max(0)
}

/// One row per step: `[{ step, delayDays, sendAt }, ...]` where `sendAt` is
/// epoch milliseconds.
pub fn preview(steps_json: &str, enrolled_at_ms: i64) -> Vec<Value> {
    let steps = parse_array(steps_json);

    let mut out = Vec::with_capacity(steps.len());
    let mut cursor = enrolled_at_ms;
    for (i, step) in steps.iter().enumerate() {
        let days = delay_days(step);
        if i > 0 {
            cursor += days * DAY_MS;
        } else {
            cursor = enrolled_at_ms + days * DAY_MS;
        }
        out.push(json!({
            "step": i,
            "delayDays": days,
            "sendAt": cursor,
            // Raw casing: subjects are rendered to users.
            "subject": as_text(step.get("subject")),
        }));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const DAY: i64 = 86_400_000;
    const ENROLLED: i64 = 1_796_299_200_000; // 2026-12-03T12:00:00Z

    #[test]
    fn sample_three_step_drip_accumulates() {
        // Matches the "Load Sample Drip" defaults: 0, 3, 7 days.
        let steps = json!([
            {"delayDays": 0, "subject": "Welcome"},
            {"delayDays": 3, "subject": "Documents"},
            {"delayDays": 7, "subject": "Book"}
        ])
        .to_string();

        let out = preview(&steps, ENROLLED);
        assert_eq!(out.len(), 3);
        assert_eq!(out[0]["sendAt"], ENROLLED);
        assert_eq!(out[1]["sendAt"], ENROLLED + 3 * DAY);
        // Cumulative: 3 days then +7, not from enrollment.
        assert_eq!(out[2]["sendAt"], ENROLLED + 10 * DAY);
        assert_eq!(out[0]["subject"], "Welcome");
    }

    #[test]
    fn zero_delay_steps_all_land_on_enrollment() {
        let steps = json!([
            {"delayDays": 0},
            {"delayDays": 0},
            {"delayDays": 0}
        ])
        .to_string();
        let out = preview(&steps, ENROLLED);
        assert!(out.iter().all(|s| s["sendAt"] == ENROLLED));
    }

    #[test]
    fn missing_or_invalid_delay_defaults_to_zero() {
        let steps = json!([{}, {"delayDays": null}, {"delayDays": "soon"}]).to_string();
        let out = preview(&steps, ENROLLED);
        assert_eq!(out.len(), 3);
        assert!(out.iter().all(|s| s["delayDays"] == 0));
        assert!(out.iter().all(|s| s["sendAt"] == ENROLLED));
    }

    #[test]
    fn negative_delay_is_clamped_to_zero() {
        let steps = json!([{"delayDays": -5}]).to_string();
        let out = preview(&steps, ENROLLED);
        assert_eq!(out[0]["delayDays"], 0);
        assert_eq!(out[0]["sendAt"], ENROLLED);
    }

    #[test]
    fn empty_steps_yield_empty_schedule() {
        assert!(preview("[]", ENROLLED).is_empty());
        assert!(preview("junk", ENROLLED).is_empty());
    }
}
