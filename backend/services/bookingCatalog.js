// Tax-service catalog mirrored from the DPS booking site (Booking.jsx).
// Maps the public service name to its appointment duration in minutes.
// Realty services are intentionally excluded — those bookings are taken
// as messages for the realty team.
export const TAX_SERVICES = {
  "Tax Consultation": 30,
  "Personal Tax Preparation": 90,
  "Business Tax Preparation": 120,
  "Notary Public": 30,
  "Mobile Notary Public": 30,
  "S Corporation": 120,
  "Amended Return": 60,
  "Partnership, LLC & Form 8825": 60,
  "Return for Estates and Trusts": 90,
  "Tax Return Pickup": 60,
  "Translation": 30,
  "Form Preparation Support": 60,
  "Copy & Fax": 30,
  "Other Services": 30,
  "Business Services": 120,
};

export const TAX_PREPARERS = [
  "Pierre Polidor",
  "Dalia Pierre",
  "Severe Jacquet",
  "Jean P Cifrant",
  "Ricot Casimir",
];

export const PUBLIC_DURATIONS = [15, 30, 60, 90, 120];

export function durationForService(service) {
  const name = String(service || "").trim();
  return TAX_SERVICES[name] ?? null;
}

export function isValidService(service) {
  return durationForService(service) !== null;
}
