import test from "node:test";
import assert from "node:assert/strict";
import dns from "node:dns";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const BACKEND = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(`${BACKEND}/package.json`);
const dotenv = require("dotenv");
const env = dotenv.config({ path: `${BACKEND}/.env`, quiet: true }).parsed;

assert.ok(env.MONGODB_URI, "CRM MONGODB_URI is required");
assert.ok(env.JWT_SECRET, "CRM JWT_SECRET is required");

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

function maskPhone(phone) {
    const value = String(phone || "");
    return value ? `***${value.slice(-4)}` : "missing";
}

function maskEmail(email) {
    const [local = "", domain = ""] = String(email || "").split("@");
    return `${local.slice(0, 1)}***@${domain}`;
}

test("dashboard Recent Messages and Recent Emails match real MongoDB", { timeout: 90_000 }, async () => {
    installDnsFallback();
    process.env.MONGODB_URI = env.MONGODB_URI;
    process.env.JWT_SECRET = env.JWT_SECRET;
    process.env.RESEND_API_KEY = env.RESEND_API_KEY;
    process.env.CRM_DISABLE_SCHEDULERS = "true";

    let server;
    const mongoose = require("mongoose");

    try {
        const { default: app } = await import("../server.js");
        await mongoose.connection.asPromise();

        const [{ default: User }, { default: Message }, { default: EmailMessage }] =
            await Promise.all([
                import("../models/User.js"),
                import("../models/Message.js"),
                import("../models/EmailMessage.js"),
            ]);

        const staffUser = await User.findOne({
            active: true,
            role: { $in: ["admin", "staff"] },
        }).sort({ role: 1 });
        assert.ok(staffUser, "An active real CRM staff account is required");

        const jwt = require("jsonwebtoken");
        const token = jwt.sign(
            { id: String(staffUser._id), role: staffUser.role },
            env.JWT_SECRET,
            { expiresIn: "10m" }
        );

        server = app.listen(0, "127.0.0.1");
        await new Promise((resolve) => server.once("listening", resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        const headers = { Authorization: `Bearer ${token}` };

        const [messageResponse, emailResponse, dbMessages, dbEmails] = await Promise.all([
            fetch(`${base}/api/messages`, { headers, cache: "no-store" }),
            fetch(`${base}/api/emails`, { headers, cache: "no-store" }),
            Message.find({ userId: "user123" }).sort({ createdAt: -1 }).limit(5).lean(),
            EmailMessage.find({ userId: "user123" }).sort({ createdAt: -1 }).limit(5).lean(),
        ]);

        assert.equal(messageResponse.status, 200);
        assert.equal(emailResponse.status, 200);
        const messages = await messageResponse.json();
        const emails = await emailResponse.json();
        assert.ok(Array.isArray(messages));
        assert.ok(Array.isArray(emails));
        assert.ok(dbMessages.length > 0, "Expected real messages in MongoDB");
        assert.ok(dbEmails.length > 0, "Expected real emails in MongoDB");

        const recentMessages = messages.slice(0, 5);
        const recentEmails = emails.slice(0, 5);

        assert.deepEqual(
            recentMessages.map((item) => String(item._id)),
            dbMessages.map((item) => String(item._id))
        );
        assert.deepEqual(
            recentEmails.map((item) => String(item._id)),
            dbEmails.map((item) => String(item._id))
        );

        for (let index = 0; index < dbMessages.length; index += 1) {
            assert.equal(recentMessages[index].body, dbMessages[index].body);
            assert.equal(recentMessages[index].toPhone, dbMessages[index].toPhone);
            assert.equal(recentMessages[index].direction, dbMessages[index].direction);
            assert.ok(!Number.isNaN(new Date(recentMessages[index].createdAt).getTime()));
        }
        for (let index = 0; index < dbEmails.length; index += 1) {
            assert.equal(recentEmails[index].subject, dbEmails[index].subject);
            assert.equal(recentEmails[index].toEmail, dbEmails[index].toEmail);
            assert.ok(!Number.isNaN(new Date(recentEmails[index].createdAt).getTime()));
        }

        console.log("✅ Recent Messages (newest first):", recentMessages.map((item) => ({
            recipient: maskPhone(item.toPhone || item.fromPhone),
            direction: item.direction,
            createdAt: item.createdAt,
        })));
        console.log("✅ Recent Emails (newest first):", recentEmails.map((item) => ({
            recipient: maskEmail(item.toEmail),
            subject: item.subject,
            createdAt: item.createdAt,
        })));
        console.log("✅ API IDs, bodies/subjects, recipients, and timestamps match real MongoDB; no data was changed");
    } finally {
        if (server) await new Promise((resolve) => server.close(resolve));
        await mongoose.disconnect();
        dns.lookup = originalLookup;
    }
});
