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
