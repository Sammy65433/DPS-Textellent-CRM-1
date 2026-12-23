// Preparer directory for appointment reminders and staff identity matching.
// Keys must match the tax_preparer names used on appointments exactly.
export const PREPARER_DIRECTORY = {
  "Dalia Pierre": {
    phone: "+19089678199",
    email: "hyppodal.14@gmail.com",
  },
  "Pierre Polidor": {
    phone: "+19737045264",
    email: "pierrepolidor741@gmail.com",
  },
  "Severe Jacquet": {
    phone: "+19084195317",
    email: "severejacquet@gmail.com",
  },
  "Jean P Cifrant": {
    phone: "+19738647274",
    email: "jcifrant@gmail.com",
  },
  "Ricot Casimir": {
    phone: "+19738859929",
    email: "ricot.casimir@gmail.com",
  },
};

export function preparerPhone(name) {
  return PREPARER_DIRECTORY[String(name || "").trim()]?.phone || null;
}

export function preparerEmail(name) {
  return PREPARER_DIRECTORY[String(name || "").trim()]?.email || null;
}

const PREPARER_NAMES = Object.keys(PREPARER_DIRECTORY);

// Resolves a CRM user document to the canonical preparer name, matching by
// account name first, then by account email. Falls back to the raw name.
export function resolvePreparerForUser(user) {
  if (!user) return "";
  const raw = (
    user.name ||
    `${user.firstName || ""} ${user.lastName || ""}`.trim()
  ).trim();
  if (PREPARER_DIRECTORY[raw]) return raw;

  const lower = raw.toLowerCase();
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

  return raw;
}
