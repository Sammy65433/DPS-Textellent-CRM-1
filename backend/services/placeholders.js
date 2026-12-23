export const COMPANY_INFO = {
  companyName: "DPS Professional Tax Services",
  companyPhone: "(973) 327-2340",
  companyEmail: "info@DPStaxpro.com",
  companyAddress: "1811 Springfield Ave, Maplewood, NJ 07040",
  companyWebsite: "https://www.dpstaxpro.com",
};

/* AI copy endpoints sometimes leak their {"subject","body"} JSON envelope
 * into message text (especially when the model's JSON is truncated). Recover
 * the inner body so clients never receive raw JSON. */
function unwrapJsonEnvelope(text) {
  const trimmed = String(text ?? "").trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  // Locate a {"subject"...} / {"body"...} envelope anywhere in the text —
  // it can be appended after the real message, not just at the start.
  const envStart = unfenced.search(/\{\s*"(?:subject|body)"\s*:/);
  if (envStart === -1) return trimmed;

  const before = unfenced.slice(0, envStart).trim();
  const envelope = unfenced.slice(envStart);

  const unescape = (s) =>
    String(s || "")
      .replace(/\\"/g, '"')
      .replace(/\\n/g, "\n")
      .replace(/\\t/g, "\t");

  let body = null;
  try {
    const parsed = JSON.parse(envelope);
    if (parsed && typeof parsed === "object" && typeof parsed.body === "string" && parsed.body.trim()) {
      body = parsed.body;
    }
  } catch {
    const match = envelope.match(/"body"\s*:\s*"((?:[^"\\]|\\.)*)/);
    if (match) body = unescape(match[1]);
  }

  // Real message text precedes the leaked envelope — keep it and drop the JSON.
  if (before) return before;
  return body || trimmed;
}

/* Single source of truth for {{placeholder}} substitution in outbound
 * SMS/email copy. Every sender must use this so staff never see raw
 * placeholders like {{companyEmail}} go out to clients. */
export function renderPlaceholders(text, contact) {
  let result = unwrapJsonEnvelope(text)
    .replace(/{{firstName}}/g, contact?.firstName || "")
    .replace(/{{lastName}}/g, contact?.lastName || "")
    .replace(/{{fullName}}/g, `${contact?.firstName || ""} ${contact?.lastName || ""}`.trim() || contact?.name || "there");

  for (const [key, val] of Object.entries(COMPANY_INFO)) {
    result = result.replace(new RegExp(`{{${key}}}`, "g"), val);
  }

  return result;
}
