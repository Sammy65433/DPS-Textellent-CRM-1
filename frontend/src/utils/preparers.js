// Preparer directory mirrored from backend/services/preparerDirectory.js.
// Used to map a signed-in staff account to the preparer name on appointments
// so each preparer only sees their own bookings.
export const PREPARER_DIRECTORY = {
  "Dalia Pierre": { phone: "+19089678199", email: "hyppodal.14@gmail.com" },
  "Pierre Polidor": { phone: "+19737045264", email: "pierrepolidor741@gmail.com" },
  "Severe Jacquet": { phone: "+19084195317", email: "severejacquet@gmail.com" },
  "Jean P Cifrant": { phone: "+19738647274", email: "jcifrant@gmail.com" },
  "Ricot Casimir": { phone: "+19738859929", email: "ricot.casimir@gmail.com" },
};

const PREPARER_NAMES = Object.keys(PREPARER_DIRECTORY);

// Returns the canonical preparer name for a staff user, matching by account
// name first, then by account email. Falls back to the raw name so unknown
// staff still get name-based filtering.
export function resolvePreparerName(user) {
  if (!user) return "";

  const rawName = (
    user.name ||
    `${user.firstName || ""} ${user.lastName || ""}`.trim()
  ).trim();

  const exact = PREPARER_NAMES.find((name) => name === rawName);
  if (exact) return exact;

  const lower = rawName.toLowerCase();
  const byName = PREPARER_NAMES.find((name) => name.toLowerCase() === lower);
  if (byName) return byName;

  const email = String(user.email || "").trim().toLowerCase();
  if (email) {
    const byEmail = PREPARER_NAMES.find(
      (name) =>
        PREPARER_DIRECTORY[name].email &&
        PREPARER_DIRECTORY[name].email.toLowerCase() === email
    );
    if (byEmail) return byEmail;
  }

  return rawName;
}
