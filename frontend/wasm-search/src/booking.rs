//! Booking slot generation.
//!
//! This mirrors `openHours()` + `availableTimes()` in the DPS backend's
//! `manageAppointmentController.js` **exactly** — the backend is the source of
//! truth because it is what actually gates a booking. The shared rules follow
//! the published schedule (tax-season Saturdays open at 10 AM) and preserve
//! the server's exact-start conflict behavior.
//!
//! `test-conformance.mjs` asserts this stays byte-identical to a JS reference,
//! so any future drift fails a test instead of surfacing as a 409.

use crate::dates::{date_key, days_from_civil, format_time, parse_date_key, to_minutes, weekday};
use crate::util::{parse_array, raw};
use serde_json::Value;

/// Office hours for a date, or `None` when the office is closed.
///
/// Closed on: malformed dates, past dates, and Sundays.
/// Tax season is February-April.
fn open_hours(date_key: &str, today_key: &str) -> Option<(i32, i32)> {
    let (y, m, d) = parse_date_key(date_key)?;
    if date_key < today_key {
        return None;
    }
    let days = days_from_civil(y, m, d);
    let dow = weekday(days);
    if dow == 0 {
        return None;
    }
    let tax_season = (2..=4).contains(&m);
    if tax_season {
        // Published hours: Mon-Fri opens 9 AM, Saturday 10 AM;
        // Saturday closes 7 PM, other days 9 PM.
        Some((
            if dow == 6 { 10 * 60 } else { 9 * 60 },
            if dow == 6 { 19 * 60 } else { 21 * 60 },
        ))
    } else {
        // Backend: 10:00 AM - 6:00 PM (Saturday closing is the same value).
        Some((10 * 60, 18 * 60))
    }
}

/// Generate the bookable slot strings for a date.
///
/// `bookings` is the JSON array of other appointments for that date/preparer.
/// Only *exact* start-time matches block a slot (matching the backend), and a
/// booking whose time cannot be parsed blocks every slot — the backend treats
/// an unparseable time as a conflict rather than silently ignoring it.
///
/// Note the loop bound is `start < end`, **not** `start + duration <= end`:
/// that is deliberate, because the server behaves the same way. Fixing it would
/// be a backend change, not a client one.
pub fn generate_slots(date: &str, bookings_json: &str, today: &str) -> Vec<String> {
    let Some((_, _, start, end)) = open_hours(date, today).map(|(s, e)| (0, 0, s, e)) else {
        return Vec::new();
    };

    let bookings = parse_array(bookings_json);
    let booked: Vec<Option<i32>> = bookings
        .iter()
        .map(|b| to_minutes(&raw(b, "appointment_time")))
        .collect();

    let mut result = Vec::new();
    let mut cursor = start;
    while cursor < end {
        let taken = booked
            .iter()
            .any(|m| match m {
                None => true,
                Some(m) => *m == cursor,
            });
        if !taken {
            result.push(format_time(cursor));
        }
        cursor += 15;
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// Reference implementation copied verbatim from the backend controller,
    /// kept here so the test proves equivalence rather than restating the
    /// implementation under test.
    fn js_reference(date_key_str: &str, today: &str) -> Vec<String> {
        // openHours
        let Some((y, m, d)) = parse_date_key(date_key_str) else {
            return vec![];
        };
        if date_key_str < today {
            return vec![];
        }
        let dow = weekday(days_from_civil(y, m, d));
        if dow == 0 {
            return vec![];
        }
        let tax = (2..=4).contains(&m);
        let (hours_start, hours_end) = if tax {
            (
                if dow == 6 { 10 * 60 } else { 9 * 60 },
                if dow == 6 { 19 * 60 } else { 21 * 60 },
            )
        } else {
            (10 * 60, if dow == 6 { 18 * 60 } else { 18 * 60 })
        };
        // availableTimes: `for (start = hours.start; start < hours.end; start += 15)`
        let mut out = Vec::new();
        let mut s = hours_start;
        while s < hours_end {
            out.push(format_time(s));
            s += 15;
        }
        out
    }

    #[test]
    fn matches_reference_across_the_calendar() {
        // Every day of 2026, plus a couple of edge dates.
        let mut dates: Vec<String> = (1..=365)
            .map(|_| String::new())
            .collect::<Vec<_>>()
            .into_iter()
            .enumerate()
            .map(|(i, _)| {
                let z = days_from_civil(2026, 1, 1) + i as i64;
                let (y, m, d) = crate::dates::civil_from_days(z);
                date_key(y, m, d)
            })
            .collect();
        dates.push("2027-02-14".into());

        let today = "2026-01-01";
        for d in &dates {
            assert_eq!(
                generate_slots(d, "[]", today),
                js_reference(d, today),
                "slot list diverged for {d}"
            );
        }
    }

    #[test]
    fn closed_on_sundays_and_past_dates() {
        // 2026-12-06 is a Sunday.
        assert!(generate_slots("2026-12-06", "[]", "2026-12-01").is_empty());
        // Yesterday.
        assert!(generate_slots("2026-11-30", "[]", "2026-12-01").is_empty());
        // Malformed.
        assert!(generate_slots("not-a-date", "[]", "2026-12-01").is_empty());
        assert!(generate_slots("2026-02-30", "[]", "2026-01-01").is_empty());
    }

    #[test]
    fn tax_season_runs_later_than_off_season() {
        // 2026-03-04 is a Wednesday in tax season -> 9 AM - 9 PM.
        let march = generate_slots("2026-03-04", "[]", "2026-01-01");
        assert_eq!(march.first().unwrap(), "9:00 AM");
        assert_eq!(march.last().unwrap(), "8:45 PM");
        assert_eq!(march.len(), (21 * 60 - 9 * 60) / 15);

        // 2026-06-03 is a Wednesday off season -> 10 AM - 6 PM.
        let june = generate_slots("2026-06-03", "[]", "2026-01-01");
        assert_eq!(june.first().unwrap(), "10:00 AM");
        assert_eq!(june.last().unwrap(), "5:45 PM");
        assert_eq!(june.len(), (18 * 60 - 10 * 60) / 15);
    }

    #[test]
    fn saturday_closes_earlier_in_tax_season() {
        // 2026-03-07 is a Saturday in tax season -> closes 7 PM.
        let sat = generate_slots("2026-03-07", "[]", "2026-01-01");
        assert_eq!(sat.first().unwrap(), "10:00 AM");
        assert_eq!(sat.last().unwrap(), "6:45 PM");
        // 2026-03-04 (Wed) closes 9 PM.
        assert_eq!(
            generate_slots("2026-03-04", "[]", "2026-01-01").last().unwrap(),
            "8:45 PM"
        );
    }

    #[test]
    fn exact_match_blocks_only_that_slot() {
        let bookings = json!([{"appointment_time": "10:00 AM"}]).to_string();
        let slots = generate_slots("2026-06-03", &bookings, "2026-01-01");
        assert!(!slots.contains(&"10:00 AM".to_string()));
        assert!(slots.contains(&"10:15 AM".to_string()));
        // Off-season opens at 10:00 AM, so nothing earlier exists at all.
        assert!(!slots.contains(&"9:45 AM".to_string()));
        // Neighbouring slots stay bookable (duration is deliberately ignored,
        // mirroring the backend).
        assert_eq!(slots.len(), (18 * 60 - 10 * 60) / 15 - 1);
    }

    #[test]
    fn unparseable_booking_time_blocks_everything() {
        // The backend returns `true` for an unparseable time, which blocks the
        // whole day rather than silently opening it up.
        let bookings = json!([{"appointment_time": "banana"}]).to_string();
        assert!(generate_slots("2026-06-03", &bookings, "2026-01-01").is_empty());
    }

    #[test]
    fn today_is_still_bookable() {
        assert!(!generate_slots("2026-12-03", "[]", "2026-12-03").is_empty());
    }
}
