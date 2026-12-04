import test from "node:test";
import assert from "node:assert/strict";
import dns from "node:dns";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const BACKEND = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(`${BACKEND}/package.json`);
const env = require("dotenv").config({ path: `${BACKEND}/.env`, quiet: true }).parsed;
assert.ok(env.MONGODB_URI && env.JWT_SECRET && env.DPS_API_URL && env.DPS_STAFF_API_KEY);

const originalLookup = dns.lookup;
function installDnsFallback() {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
    dns.lookup = (hostname, options, callback) => {
        const opts = typeof options === "function" ? {} : options;
        const cb = typeof options === "function" ? options : callback;
        originalLookup(hostname, options, (error, address, family) => {
            if (!error) return cb(null, address, family);
            dns.resolve4(hostname, (resolveError, addresses) => {
                if (resolveError || !addresses?.length) return cb(error);
                if (opts?.all) return cb(null, [{ address: addresses[0], family: 4 }]);
                return cb(null, addresses[0], 4);
            });
        });
    };
}

test("real contact document links and staff document endpoints respond correctly", { timeout: 120_000 }, async () => {
    installDnsFallback();
    Object.assign(process.env, {
        MONGODB_URI: env.MONGODB_URI,
        JWT_SECRET: env.JWT_SECRET,
        RESEND_API_KEY: env.RESEND_API_KEY,
        DPS_API_URL: env.DPS_API_URL,
        DPS_STAFF_API_KEY: env.DPS_STAFF_API_KEY,
        CRM_DISABLE_SCHEDULERS: "true",
    });

    let server;
    const mongoose = require("mongoose");
    try {
        const { default: app } = await import("../server.js");
        await mongoose.connection.asPromise();
        const [{ default: User }, { default: Contact }, { default: EmailMessage }] = await Promise.all([
            import("../models/User.js"),
            import("../models/Contact.js"),
            import("../models/EmailMessage.js"),
        ]);
        const staffUser = await User.findOne({ active: true, role: { $in: ["admin", "staff"] } }).sort({ role: 1 });
        assert.ok(staffUser);

        const token = require("jsonwebtoken").sign(
            { id: String(staffUser._id), role: staffUser.role },
            env.JWT_SECRET,
            { expiresIn: "10m" }
        );
        const contacts = await Contact.find({ userId: "user123" })
            .select("+supabaseCustomerId")
            .sort({ createdAt: -1 })
            .limit(12);
        assert.ok(contacts.length > 0);

        server = app.listen(0, "127.0.0.1");
        await new Promise((resolve) => server.once("listening", resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        let linkedCount = 0;
        let emailResolvedCount = 0;
        let populatedEmailThreads = 0;

        for (const contact of contacts) {
            const response = await fetch(
                `${base}/api/staff/contacts/${contact._id}/documents`,
                { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
            );
            const data = await response.json().catch(() => ({}));

            const linkedDuplicate = contacts.some((other) =>
                String(other._id) !== String(contact._id) &&
                other.email === contact.email &&
                Boolean(other.supabaseCustomerId)
            );
            const canResolve = Boolean(contact.supabaseCustomerId) || linkedDuplicate;

            if (contact.supabaseCustomerId) linkedCount += 1;
            if (canResolve) {
                assert.equal(response.status, 200, `Linked contact ${contact._id}: ${JSON.stringify(data)}`);
                assert.ok(Array.isArray(data.documents));
                if (!contact.supabaseCustomerId && linkedDuplicate) {
                    emailResolvedCount += 1;
                    assert.equal(data.linkedByEmail, true);
                }
            } else {
                assert.equal(response.status, 409);
                assert.match(data.message || "", /no connected client account/);
            }

            const expectedEmailConditions = [{ contactId: contact._id }];
            if (contact.email) expectedEmailConditions.push({ toEmail: contact.email });
            const expectedEmailCount = await EmailMessage.countDocuments({
                userId: "user123",
                $or: expectedEmailConditions,
            });
            const emailResponse = await fetch(`${base}/api/emails/contact/${contact._id}`, {
                headers: { Authorization: `Bearer ${token}` },
                cache: "no-store",
            });
            const emailThread = await emailResponse.json();
            assert.equal(emailResponse.status, 200);
            assert.equal(emailThread.length, expectedEmailCount);
            if (emailThread.length > 0) populatedEmailThreads += 1;

            console.log({
                contact: `${contact.firstName || ""} ${contact.lastName || ""}`.trim(),
                email: `${String(contact.email || "").slice(0, 1)}***@${String(contact.email || "").split("@")[1] || ""}`,
                linked: Boolean(contact.supabaseCustomerId),
                linkedByEmail: Boolean(data.linkedByEmail),
                status: response.status,
                documents: Array.isArray(data.documents) ? data.documents.length : null,
                emailHistory: emailThread.length,
            });
        }

        assert.ok(linkedCount > 0, "Expected at least one linked DPS client contact");
        assert.ok(emailResolvedCount > 0, "Expected a duplicate contact to resolve through its linked email");
        assert.ok(populatedEmailThreads > 0, "Expected at least one real contact email thread");
        console.log(`✅ ${linkedCount} direct links and ${emailResolvedCount} duplicate-email links returned real DPS documents; truly unlinked contacts returned a clear 409 explanation`);
        console.log(`✅ ${populatedEmailThreads} contact email histories matched real MongoDB, including same-email records`);
    } finally {
        if (server) await new Promise((resolve) => server.close(resolve));
        await mongoose.disconnect();
        dns.lookup = originalLookup;
    }
});
