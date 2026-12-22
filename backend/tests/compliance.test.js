import test from "node:test";
import assert from "node:assert/strict";

import {
  appointmentEmailConsent,
  appointmentSmsConsent,
  campaignEligibility,
  classifySmsKeyword,
  emailMarketingEligible,
  normalizeSmsKeyword,
  normalizeSmsPhone,
  parseConsentValue,
  smsMarketingEligible,
  smsPhoneKey,
  smsPhoneLookupCandidates,
} from "../services/marketingCompliance.js";
import {
  isPermanentSmsError,
  smsErrorCode,
  smsRetryDelayMs,
} from "../services/smsRetryService.js";
import {
  createUnsubscribeToken,
  verifyEmailToken,
} from "../services/emailCompliance.js";

test("SMS opt-out and opt-in keywords are classified", () => {
  assert.deepEqual(classifySmsKeyword("STOP"), { type: "opt_out", keyword: "stop" });
  assert.deepEqual(classifySmsKeyword(" stop! "), { type: "opt_out", keyword: "stop" });
  assert.deepEqual(classifySmsKeyword("STOPALL"), { type: "opt_out", keyword: "stopall" });
  assert.deepEqual(classifySmsKeyword("START"), { type: "opt_in", keyword: "start" });
  assert.equal(classifySmsKeyword("cancel my appointment"), null);
  assert.equal(normalizeSmsKeyword("Unsubscribe."), "unsubscribe");
});

test("consent values parse booleans and common strings", () => {
  assert.equal(parseConsentValue(true), true);
  assert.equal(parseConsentValue("yes"), true);
  assert.equal(parseConsentValue("opted_in"), true);
  assert.equal(parseConsentValue(false), false);
  assert.equal(parseConsentValue("no"), false);
  assert.equal(parseConsentValue(""), null);
  assert.equal(parseConsentValue(undefined), null);
});

test("phone normalization supports stored digits and E.164", () => {
  assert.equal(normalizeSmsPhone("(973) 555-1234"), "19735551234");
  assert.equal(normalizeSmsPhone("+1 973 555 1234"), "19735551234");
  assert.equal(smsPhoneKey("9735551234"), "9735551234");
  assert.ok(smsPhoneLookupCandidates("9735551234").includes("19735551234"));
  assert.ok(smsPhoneLookupCandidates("9735551234").includes("9735551234"));
});

test("DPS appointment consent is only granted when source records it", () => {
  assert.deepEqual(appointmentSmsConsent({ sms_consent: true }), {
    granted: true,
    source: "DPS appointment booking",
  });
  assert.equal(appointmentSmsConsent({ sms_consent: false }).granted, false);
  assert.equal(appointmentSmsConsent({}).granted, false);
  assert.equal(appointmentEmailConsent({ emailConsent: "yes" }).granted, true);
  assert.equal(appointmentEmailConsent({ marketing_email_consent: "no" }).granted, false);
});

test("marketing eligibility requires consent and respects suppression", () => {
  const contact = {
    phone: "9735551234",
    email: "client@example.com",
    smsMarketingConsent: true,
    smsOptedOutAt: null,
    emailMarketingConsent: true,
    emailOptedOutAt: null,
  };

  assert.equal(smsMarketingEligible(contact, new Set()), true);
  assert.equal(smsMarketingEligible(contact, new Set(["19735551234"])), false);
  assert.equal(smsMarketingEligible({ ...contact, smsMarketingConsent: false }, new Set()), false);
  assert.equal(smsMarketingEligible({ ...contact, smsOptedOutAt: new Date() }, new Set()), false);
  assert.equal(emailMarketingEligible(contact), true);
  assert.equal(emailMarketingEligible({ ...contact, emailOptedOutAt: new Date() }), false);

  const both = campaignEligibility(contact, "both", new Set());
  assert.deepEqual(both, { sms: true, email: true });
  const suppressed = campaignEligibility(contact, "both", new Set(["9735551234"]));
  assert.deepEqual(suppressed, { sms: false, email: true });
});

test("retry delays and permanent Twilio errors are classified", () => {
  assert.equal(smsRetryDelayMs(1), 60_000);
  assert.equal(smsRetryDelayMs(2), 300_000);
  assert.equal(smsRetryDelayMs(3), 900_000);
  assert.equal(smsErrorCode({ code: 21211 }), "21211");
  assert.equal(isPermanentSmsError({ code: "21211" }), true);
  assert.equal(isPermanentSmsError({ code: "30003" }), false);
});

test("unsubscribe tokens round-trip and reject tampering", () => {
  const token = createUnsubscribeToken("507f1f77bcf86cd799439011");
  assert.ok(token);

  const payload = verifyEmailToken(token);
  assert.equal(payload.cid, "507f1f77bcf86cd799439011");
  assert.equal(payload.ch, "email");

  assert.equal(verifyEmailToken(`${token}x`), null);
  assert.equal(verifyEmailToken("not-a-token"), null);
  assert.equal(verifyEmailToken(""), null);
});
