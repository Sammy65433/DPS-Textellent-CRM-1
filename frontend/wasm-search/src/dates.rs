//! Civil-date and clock helpers.
//!
//! Hand-rolled (no `chrono`) so the WASM binary stays small and the crate builds
//! without network access. Everything here is pure integer math — no locale data
//! and no timezone database. Callers pass the browser's UTC offset in minutes
//! explicitly, which keeps results deterministic and unit-testable.

/// Days since 1970-01-01 for a civil (Y, M, D) date. Howard Hinnant's algorithm.
pub fn days_from_civil(y: i32, m: u32, d: u32) -> i64 {
    let y = y as i64 - i64::from(m <= 2);
    let m = i64::from(m);
    let d = i64::from(d);
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

/// Inverse of [`days_from_civil`].
pub fn civil_from_days(z: i64) -> (i32, u32, u32) {
    let z = z + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (
        (y + i64::from(m <= 2)) as i32,
        m as u32,
        d as u32,
    )
}

/// 0 = Sunday .. 6 = Saturday. 1970-01-01 was a Thursday (4).
pub fn weekday(days: i64) -> u32 {
    (((days % 7) + 7 + 4) % 7) as u32
}

/// Parse a `YYYY-MM-DD` key, rejecting impossible civil dates such as
/// `2026-02-30` (round-trip through the day counter catches those).
pub fn parse_date_key(key: &str) -> Option<(i32, u32, u32)> {
    if !key.is_ascii() || key.len() != 10 {
        return None;
    }
    let b = key.as_bytes();
    if b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let y: i32 = key[0..4].parse().ok()?;
    let m: u32 = key[5..7].parse().ok()?;
    let d: u32 = key[8..10].parse().ok()?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let (cy, cm, cd) = civil_from_days(days_from_civil(y, m, d));
    if (cy, cm, cd) != (y, m, d) {
        return None;
    }
    Some((y, m, d))
}

/// Format a civil date as `YYYY-MM-DD`.
pub fn date_key(y: i32, m: u32, d: u32) -> String {
    format!("{y:04}-{m:02}-{d:02}")
}

/// Parse `H:MM AM|PM` (1-2 digit hour, exactly 2 digits, single space).
/// Mirrors the JS regex `^(\d{1,2}):(\d{2}) (AM|PM)$` exactly, including
/// rejecting `9:0 AM` and `9:00  AM`.
pub fn to_minutes(time: &str) -> Option<i32> {
    let mut parts = time.split(' ');
    let hm = parts.next()?;
    let mer = parts.next()?;
    if parts.next().is_some() {
        return None;
    }
    let (hpart, mpart) = hm.split_once(':')?;
    if !(1..=2).contains(&hpart.len()) || mpart.len() != 2 {
        return None;
    }
    let h: i32 = hpart.parse().ok()?;
    let m: i32 = mpart.parse().ok()?;
    if !(1..=12).contains(&h) || !(0..=59).contains(&m) {
        return None;
    }
    let pm = match mer {
        "PM" => true,
        "AM" => false,
        _ => return None,
    };
    Some((h % 12 + if pm { 12 } else { 0 }) * 60 + m)
}

/// Format minutes-since-midnight as `h:MM AM|PM` (noon is `12:00 PM`).
pub fn format_time(total_minutes: i32) -> String {
    let hour24 = total_minutes / 60;
    let minute = total_minutes % 60;
    let h12 = hour24 % 12;
    let hour = if h12 == 0 { 12 } else { h12 };
    format!(
        "{}:{:02} {}",
        hour,
        minute,
        if hour24 >= 12 { "PM" } else { "AM" }
    )
}

/// Parse an ISO-8601 timestamp to epoch milliseconds.
///
/// Accepts `YYYY-MM-DDTHH:MM:SS[.fff][Z|±HH:MM|±HHMM]`. A timestamp with no
/// zone is treated as local time (matching `new Date(iso)` in JS), so
/// `tz_offset_min` must be the browser's `Date.prototype.getTimezoneOffset()`
/// (positive west of Greenwich, e.g. 300 for EST).
pub fn parse_iso_ms(s: &str, tz_offset_min: i64) -> Option<i64> {
    if !s.is_ascii() || s.len() < 19 {
        return None;
    }
    let b = s.as_bytes();
    if b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    if b[10] != b'T' && b[10] != b' ' {
        return None;
    }
    if b[13] != b':' || b[16] != b':' {
        return None;
    }

    let y: i32 = s[0..4].parse().ok()?;
    let m: u32 = s[5..7].parse().ok()?;
    let d: u32 = s[8..10].parse().ok()?;
    let hh: i64 = s[11..13].parse().ok()?;
    let mm: i64 = s[14..16].parse().ok()?;
    let ss: i64 = s[17..19].parse().ok()?;
    if !(0..=23).contains(&hh) || !(0..=59).contains(&mm) || !(0..=60).contains(&ss) {
        return None;
    }

    let mut idx = 19;
    let mut frac_ms: i64 = 0;
    if idx < b.len() && b[idx] == b'.' {
        idx += 1;
        let start = idx;
        while idx < b.len() && b[idx].is_ascii_digit() {
            idx += 1;
        }
        let digits = &s[start..idx];
        if digits.is_empty() {
            return None;
        }
        let mut padded = String::with_capacity(3);
        for i in 0..3 {
            padded.push(digits.as_bytes().get(i).map(|&c| c as char).unwrap_or('0'));
        }
        frac_ms = padded.parse::<i64>().unwrap_or(0);
    }

    // Default: zone-less timestamps are local. `Z` is UTC; an explicit offset
    // overrides both.
    let mut offset_sec = -tz_offset_min * 60;
    if idx < b.len() {
        match b[idx] {
            b'Z' | b'z' => {
                offset_sec = 0;
                idx += 1;
            }
            b'+' | b'-' => {
                let sign: i64 = if b[idx] == b'-' { -1 } else { 1 };
                idx += 1;
                if idx + 2 > b.len() {
                    return None;
                }
                let oh: i64 = s[idx..idx + 2].parse().ok()?;
                idx += 2;
                let mut om: i64 = 0;
                if idx < b.len() && b[idx] == b':' {
                    idx += 1;
                    if idx + 2 > b.len() {
                        return None;
                    }
                    om = s[idx..idx + 2].parse().ok()?;
                    idx += 2;
                }
                offset_sec = sign * (oh * 3600 + om * 60);
            }
            _ => {}
        }
    }

    let days = days_from_civil(y, m, d);
    let secs = days * 86_400 + hh * 3600 + mm * 60 + ss;
    Some(secs * 1000 + frac_ms - offset_sec * 1000)
}

/// Coerce a JSON value to epoch ms, accepting either an ISO string or a raw
/// numeric timestamp. Returns `None` when unparseable.
pub fn value_to_ms(v: Option<&serde_json::Value>, tz_offset_min: i64) -> Option<i64> {
    match v {
        Some(serde_json::Value::String(s)) => parse_iso_ms(s, tz_offset_min),
        Some(serde_json::Value::Number(n)) => n.as_i64(),
        _ => None,
    }
}

/// `M/D/YYYY` in the browser's local timezone — matches
/// `Date.prototype.toLocaleDateString("en-US")` (no zero padding).
pub fn locale_date_key(ms: i64, tz_offset_min: i64) -> String {
    let (y, m, d) = local_civil(ms, tz_offset_min);
    format!("{}/{}/{}", m, d, y)
}

/// `YYYY-MM-DD` in the browser's local timezone.
pub fn epoch_to_date_key(ms: i64, tz_offset_min: i64) -> String {
    let (y, m, d) = local_civil(ms, tz_offset_min);
    date_key(y, m, d)
}

/// Shift an epoch timestamp into the given UTC offset and split it into a
/// civil date. `tz_offset_min` is `Date.prototype.getTimezoneOffset()`
/// (positive west of Greenwich, e.g. 300 for EST).
fn local_civil(ms: i64, tz_offset_min: i64) -> (i32, u32, u32) {
    let local = ms - tz_offset_min * 60_000;
    let days = local.div_euclid(86_400_000);
    civil_from_days(days)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_civil_dates() {
        for (y, m, d) in [
            (1970, 1, 1),
            (2000, 2, 29),
            (2026, 12, 3),
            (2026, 1, 1),
            (2100, 3, 1),
        ] {
            let z = days_from_civil(y, m, d);
            assert_eq!(civil_from_days(z), (y, m, d), "{y}-{m}-{d}");
        }
    }

    #[test]
    fn weekday_matches_known_dates() {
        // 1970-01-01 was a Thursday.
        assert_eq!(weekday(days_from_civil(1970, 1, 1)), 4);
        // 2026-12-03 is a Thursday.
        assert_eq!(weekday(days_from_civil(2026, 12, 3)), 4);
        // 2026-12-06 is a Sunday.
        assert_eq!(weekday(days_from_civil(2026, 12, 6)), 0);
        // 2026-12-05 is a Saturday.
        assert_eq!(weekday(days_from_civil(2026, 12, 5)), 6);
    }

    #[test]
    fn rejects_impossible_date_keys() {
        assert!(parse_date_key("2026-02-30").is_none());
        assert!(parse_date_key("2026-13-01").is_none());
        assert!(parse_date_key("2026-00-10").is_none());
        assert!(parse_date_key("26-01-01").is_none());
        assert!(parse_date_key("").is_none());
        assert!(parse_date_key("2026-01-01").is_some());
    }

    #[test]
    fn parses_times_like_the_js_regex() {
        assert_eq!(to_minutes("9:00 AM"), Some(540));
        assert_eq!(to_minutes("12:00 PM"), Some(720));
        assert_eq!(to_minutes("12:00 AM"), Some(0));
        assert_eq!(to_minutes("11:59 PM"), Some(1439));
        assert_eq!(to_minutes("09:05 AM"), Some(545));
        // Must reject exactly what the JS regex rejects.
        assert_eq!(to_minutes("9:0 AM"), None);
        assert_eq!(to_minutes("9:00  AM"), None);
        assert_eq!(to_minutes("9:00AM"), None);
        assert_eq!(to_minutes("13:00 PM"), None);
        assert_eq!(to_minutes("9:60 AM"), None);
        assert_eq!(to_minutes(""), None);
    }

    #[test]
    fn formats_times_like_js() {
        assert_eq!(format_time(540), "9:00 AM");
        assert_eq!(format_time(720), "12:00 PM");
        assert_eq!(format_time(0), "12:00 AM");
        assert_eq!(format_time(1439), "11:59 PM");
        assert_eq!(format_time(60 * 17 + 45), "5:45 PM");
    }

    #[test]
    fn parses_iso_timestamps() {
        // UTC explicit.
        assert_eq!(
            parse_iso_ms("2026-12-03T17:00:00.000Z", 300),
            Some(1796317200000)
        );
        // Zone-less is local: EST (UTC-5) 17:00 local == 22:00 UTC.
        let utc = parse_iso_ms("2026-12-03T17:00:00Z", 300).unwrap();
        let local = parse_iso_ms("2026-12-03T17:00:00", 300).unwrap();
        assert_eq!(local - utc, 5 * 3600 * 1000);
        // Explicit offsets.
        assert_eq!(
            parse_iso_ms("2026-12-03T17:00:00+00:00", 300),
            parse_iso_ms("2026-12-03T17:00:00Z", 300)
        );
        assert_eq!(
            parse_iso_ms("2026-12-03T12:00:00-05:00", 300),
            parse_iso_ms("2026-12-03T17:00:00Z", 300)
        );
        assert!(parse_iso_ms("not a date", 300).is_none());
        assert!(parse_iso_ms("2026-12-03", 300).is_none());
    }

    #[test]
    fn formats_locale_date_like_js() {
        // 2026-12-03T05:00:00Z in EST (UTC-5) is 2026-12-03 00:00 local.
        assert_eq!(locale_date_key(1796274000000, 300), "12/3/2026");
        // 2026-01-05T05:00:00Z in EST is 2026-01-05 00:00 local.
        assert_eq!(locale_date_key(1767589200000, 300), "1/5/2026");
    }
}
