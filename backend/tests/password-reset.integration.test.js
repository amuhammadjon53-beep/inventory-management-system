// Forgot / reset password. Runs only with TEST_MONGODB_URI (isolated test database).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");
const request = require("supertest");

const app = require("../server");
const connectDB = require("../config/db");
const User = require("../models/User");
const PasswordReset = require("../models/PasswordReset");
const { outbox } = require("../utils/mailer");

const testUri = process.env.TEST_MONGODB_URI;

function lastResetToken(email) {
    const mail = [...outbox].reverse().find(m => m.to === email);
    assert.ok(mail, "a reset email was sent");
    const match = /\?reset=([a-f0-9]{64})/.exec(mail.text);
    assert.ok(match, "the email contains a reset link");
    return match[1];
}

test("Forgot and reset password", {
    skip: !testUri && "Set TEST_MONGODB_URI to the isolated test database",
    timeout: 60000
}, async (t) => {
    assert.equal(new URL(testUri).pathname.slice(1), "inventory_management_test");
    assert.ok(process.env.JWT_SECRET, "JWT_SECRET must be configured");
    process.env.NODE_ENV = "test"; // do not print emails
    delete process.env.RESEND_API_KEY; // never send real emails from tests
    await connectDB(testUri);

    const email = `reset-${randomUUID()}@example.com`;
    let oldToken;

    try {
        const registered = await request(app).post("/api/auth/register")
            .send({ name: "Reset Tester", email, password: "OriginalPassword1!" });
        assert.equal(registered.status, 201);
        oldToken = registered.body.token;

        await t.test("Unknown emails get the same answer and no email", async () => {
            const before = outbox.length;
            const response = await request(app).post("/api/auth/forgot-password").send({ email: "nobody-" + email });
            assert.equal(response.status, 200);
            assert.equal(outbox.length, before);
        });

        await t.test("Missing email is rejected", async () => {
            const response = await request(app).post("/api/auth/forgot-password").send({});
            assert.equal(response.status, 400);
        });

        await t.test("A reset email is sent and only a hash is stored", async () => {
            const response = await request(app).post("/api/auth/forgot-password").send({ email: email.toUpperCase() });
            assert.equal(response.status, 200);
            const token = lastResetToken(email);
            const user = await User.findOne({ email });
            const stored = await PasswordReset.findOne({ user: user._id });
            assert.ok(stored);
            assert.notEqual(stored.tokenHash, token);
        });

        await t.test("Wrong token and weak password are rejected", async () => {
            const token = lastResetToken(email);
            let response = await request(app).post("/api/auth/reset-password").send({ token: "0".repeat(64), password: "NewPassword123!" });
            assert.equal(response.status, 400);
            response = await request(app).post("/api/auth/reset-password").send({ token, password: "short" });
            assert.equal(response.status, 400);
        });

        await t.test("Reset works once, logs out old sessions and allows the new password", async () => {
            const token = lastResetToken(email);
            let response = await request(app).post("/api/auth/reset-password").send({ token, password: "NewPassword123!" });
            assert.equal(response.status, 200);

            response = await request(app).post("/api/auth/reset-password").send({ token, password: "AnotherPassword123!" });
            assert.equal(response.status, 400, "the same link cannot be used twice");

            // Wait one second so the new login token is clearly newer than the password change.
            await new Promise(resolve => setTimeout(resolve, 1100));

            response = await request(app).get("/api/auth/me").set({ Authorization: `Bearer ${oldToken}` });
            assert.equal(response.status, 401, "old sessions are logged out");

            response = await request(app).post("/api/auth/login").send({ email, password: "OriginalPassword1!" });
            assert.equal(response.status, 401);
            response = await request(app).post("/api/auth/login").send({ email, password: "NewPassword123!" });
            assert.equal(response.status, 200);

            response = await request(app).get("/api/auth/me").set({ Authorization: `Bearer ${response.body.token}` });
            assert.equal(response.status, 200);
        });

        await t.test("Expired links do not work", async () => {
            await request(app).post("/api/auth/forgot-password").send({ email });
            const token = lastResetToken(email);
            const user = await User.findOne({ email });
            await PasswordReset.updateMany({ user: user._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
            const response = await request(app).post("/api/auth/reset-password").send({ token, password: "LatePassword123!" });
            assert.equal(response.status, 400);
        });
    } finally {
        const user = await User.findOne({ email });
        if (user) await PasswordReset.deleteMany({ user: user._id });
        await User.deleteOne({ email });
        await mongoose.disconnect();
    }
});
