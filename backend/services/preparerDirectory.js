// Preparer phone directory for appointment reminders.
// Keys must match the tax_preparer names used on appointments exactly.
export const PREPARER_PHONES = {
  "Dalia Pierre": "+19089678199",
  "Pierre Polidor": "+19737045264",
  "Severe Jacquet": "+19084195317",
  "Jean P Cifrant": "+19734320077",
  "Ricot Casimir": "+19738859929",
};

export function preparerPhone(name) {
  return PREPARER_PHONES[String(name || "").trim()] || null;
}
