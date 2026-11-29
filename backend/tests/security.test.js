// Security checks that do not need a database.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const app = require("../server");
const { rateLimit } = require("../middleware/security");

test("API responses carry security headers and hide Express", async () => {
    const response = await request(app).get("/api/health");
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["x-frame-options"], "DENY");
    assert.ok(response.headers["referrer-policy"]);
    assert.equal(response.headers["x-powered-by"], undefined);
});

test("Health check reports when the database is not connected", async () => {
    const response = await request(app).get("/api/health");
    assert.equal(response.status, 503);
    assert.equal(response.body.success, false);
});

test("Unknown API routes return JSON 404", async () => {
    const response = await request(app).get("/api/does-not-exist");
    assert.equal(response.status, 404);
    assert.equal(response.body.success, false);
});

test("The website is served at / with a Content-Security-Policy", async () => {
    const response = await request(app).get("/");
    assert.equal(response.status, 200);
    assert.match(response.headers["content-type"], /text\/html/);
    assert.match(response.text, /StockWise/);
    assert.match(response.headers["content-security-policy"], /default-src 'self'/);
    assert.match(response.headers["content-security-policy"], /frame-ancestors 'none'/);
});

test("Requests without a token are rejected before touching the database", async () => {
    for (const url of ["/api/products", "/api/movements", "/api/businesses", "/api/invitations/mine", "/api/auth/me"]) {
        const response = await request(app).get(url);
        assert.equal(response.status, 401, url);
    }
});

test("Rate limiter blocks after the limit and tells when to retry", () => {
    const limiter = rateLimit({ windowMs: 60000, max: 3, key: req => req.ip });
    const results = [];
    for (let i = 0; i < 5; i++) {
        const headers = {};
        let status = 200;
        const res = {
            setHeader: (k, v) => { headers[k] = v; },
            status(code) { status = code; return this; },
            json() { return this; }
        };
        let passed = false;
        limiter({ ip: "1.2.3.4" }, res, () => { passed = true; });
        results.push({ passed, status, retry: headers["Retry-After"] });
    }
    assert.deepEqual(results.map(r => r.passed), [true, true, true, false, false]);
    assert.equal(results[3].status, 429);
    assert.ok(Number(results[3].retry) > 0);

    // A different visitor is not affected.
    let other = false;
    limiter({ ip: "5.6.7.8" }, { setHeader() {}, status() { return this; }, json() { return this; } }, () => { other = true; });
    assert.equal(other, true);
});

test("Login is rate limited per IP and email", async () => {
    const email = `limit-${Date.now()}@example.com`;
    let last;
    for (let i = 0; i < 11; i++) {
        // Bodies that fail validation fast still count as attempts.
        last = await request(app).post("/api/auth/login").send({ email, password: 123 });
    }
    assert.equal(last.status, 429);
    const otherEmail = await request(app).post("/api/auth/login").send({ email: "other-" + email, password: 123 });
    assert.notEqual(otherEmail.status, 429);
});
