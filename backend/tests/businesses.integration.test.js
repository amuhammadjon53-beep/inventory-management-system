// Integration tests for businesses, roles, invitations and data isolation.
// Runs only when TEST_MONGODB_URI points at the isolated test database.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");
const request = require("supertest");

const app = require("../server");
const connectDB = require("../config/db");
const User = require("../models/User");
const Business = require("../models/Business");
const Membership = require("../models/Membership");
const Invitation = require("../models/Invitation");
const Product = require("../models/Product");
const StockMovement = require("../models/StockMovement");

const testUri = process.env.TEST_MONGODB_URI;
const PASSWORD = "TestPassword123!";

test("Businesses: isolation, roles and invitations", {
    skip: !testUri && "Set TEST_MONGODB_URI to the isolated test database",
    timeout: 90000
}, async (t) => {
    assert.equal(new URL(testUri).pathname.slice(1), "inventory_management_test",
        "Tests must use the isolated test database");
    assert.ok(process.env.JWT_SECRET, "JWT_SECRET must be configured");
    await connectDB(testUri);

    const tag = randomUUID().slice(0, 8);
    const emails = { a: `owner-${tag}@example.com`, b: `worker-${tag}@example.com`, c: `stranger-${tag}@example.com` };
    const tokens = {};
    const businessIds = [];

    async function registerUser(key, name) {
        const response = await request(app).post("/api/auth/register").send({ name, email: emails[key], password: PASSWORD });
        assert.equal(response.status, 201);
        tokens[key] = response.body.token;
    }
    const as = (key, businessId) => {
        const headers = { Authorization: `Bearer ${tokens[key]}` };
        if (businessId) headers["X-Business-Id"] = businessId;
        return headers;
    };

    try {
        await registerUser("a", "Owner A");
        await registerUser("b", "Worker B");
        await registerUser("c", "Stranger C");

        let shopA, shopC, productA;

        await t.test("Create businesses; the creator is the owner", async () => {
            let response = await request(app).post("/api/businesses").set(as("a")).send({ name: "Shop A", currency: "KZT" });
            assert.equal(response.status, 201);
            assert.equal(response.body.data.role, "owner");
            shopA = response.body.data.id;
            businessIds.push(shopA);

            response = await request(app).post("/api/businesses").set(as("c")).send({ name: "Shop C", currency: "USD" });
            assert.equal(response.status, 201);
            shopC = response.body.data.id;
            businessIds.push(shopC);

            response = await request(app).post("/api/businesses").set(as("a")).send({ name: "X", currency: "ABC" });
            assert.equal(response.status, 400);

            response = await request(app).get("/api/businesses").set(as("a"));
            assert.deepEqual(response.body.data.map(b => b.name), ["Shop A"]);
        });

        await t.test("Inventory requests need a valid business header", async () => {
            let response = await request(app).get("/api/products").set(as("a"));
            assert.equal(response.status, 400);
            response = await request(app).get("/api/products").set(as("a", shopC));
            assert.equal(response.status, 403);
        });

        await t.test("One business never sees another business's products", async () => {
            let response = await request(app).post("/api/products").set(as("a", shopA))
                .send({ name: "Secret item", category: "General", price: 10, quantity: 5, lowStock: 1 });
            assert.equal(response.status, 201);
            productA = response.body.data.id;

            response = await request(app).get("/api/products").set(as("c", shopC));
            assert.equal(response.status, 200);
            assert.ok(!response.body.data.some(p => p.id === productA));

            response = await request(app).get("/api/movements").set(as("c", shopC));
            assert.ok(!response.body.data.some(m => m.product === productA));

            // Even if C knows the id, it cannot touch it through its own business.
            for (const [method, url, body] of [
                ["get", `/api/products/${productA}`],
                ["put", `/api/products/${productA}`, { name: "Hacked", category: "General", price: 1, quantity: 1, lowStock: 1 }],
                ["delete", `/api/products/${productA}`],
                ["post", `/api/products/${productA}/stock`, { type: "OUT", quantity: 1 }]
            ]) {
                response = await request(app)[method](url).set(as("c", shopC)).send(body);
                assert.equal(response.status, 404, `${method} ${url}`);
            }
            assert.equal((await Product.findById(productA)).quantity, 5);
        });

        await t.test("Invite B as staff, B accepts and sees Shop A", async () => {
            let response = await request(app).post(`/api/businesses/${shopA}/invitations`).set(as("a"))
                .send({ email: emails.b.toUpperCase(), role: "staff" });
            assert.equal(response.status, 201);

            response = await request(app).post(`/api/businesses/${shopA}/invitations`).set(as("a"))
                .send({ email: emails.b, role: "staff" });
            assert.equal(response.status, 409);

            response = await request(app).post(`/api/businesses/${shopA}/invitations`).set(as("a"))
                .send({ email: "new@example.com", role: "owner" });
            assert.equal(response.status, 403);

            response = await request(app).get("/api/invitations/mine").set(as("c"));
            assert.equal(response.body.data.length, 0);

            response = await request(app).get("/api/invitations/mine").set(as("b"));
            assert.equal(response.body.data.length, 1);
            assert.equal(response.body.data[0].business.name, "Shop A");
            const invitationId = response.body.data[0].id;

            response = await request(app).post(`/api/invitations/${invitationId}/accept`).set(as("c"));
            assert.equal(response.status, 404, "someone else cannot accept B's invitation");

            response = await request(app).post(`/api/invitations/${invitationId}/accept`).set(as("b"));
            assert.equal(response.status, 200);

            response = await request(app).get("/api/products").set(as("b", shopA));
            assert.ok(response.body.data.some(p => p.id === productA));
        });

        await t.test("Staff can move stock but not edit products, adjust or invite", async () => {
            let response = await request(app).post(`/api/products/${productA}/stock`).set(as("b", shopA)).send({ type: "OUT", quantity: 2 });
            assert.equal(response.status, 201);
            response = await request(app).post(`/api/products/${productA}/stock`).set(as("b", shopA)).send({ type: "ADJUST", quantity: 9 });
            assert.equal(response.status, 403);
            response = await request(app).post("/api/products").set(as("b", shopA))
                .send({ name: "Nope", category: "General", price: 1, quantity: 1, lowStock: 1 });
            assert.equal(response.status, 403);
            response = await request(app).delete(`/api/products/${productA}`).set(as("b", shopA));
            assert.equal(response.status, 403);
            response = await request(app).post(`/api/businesses/${shopA}/invitations`).set(as("b")).send({ email: emails.c, role: "staff" });
            assert.equal(response.status, 403);
            response = await request(app).put(`/api/businesses/${shopA}`).set(as("b")).send({ name: "Mine now" });
            assert.equal(response.status, 403);
        });

        await t.test("Owner promotes B; B cannot touch the owner", async () => {
            let response = await request(app).get(`/api/businesses/${shopA}/members`).set(as("a"));
            const memberB = response.body.data.members.find(m => m.user.email === emails.b);
            const memberA = response.body.data.members.find(m => m.user.email === emails.a);
            assert.equal(memberB.canManage, true);
            assert.equal(memberA.isMe, true);

            response = await request(app).put(`/api/businesses/${shopA}/members/${memberB.id}`).set(as("a")).send({ role: "manager" });
            assert.equal(response.status, 200);

            response = await request(app).post("/api/products").set(as("b", shopA))
                .send({ name: "Now allowed", category: "General", price: 1, quantity: 0, lowStock: 1 });
            assert.equal(response.status, 201);

            response = await request(app).delete(`/api/businesses/${shopA}/members/${memberA.id}`).set(as("b"));
            assert.equal(response.status, 403);
            response = await request(app).put(`/api/businesses/${shopA}/members/${memberA.id}`).set(as("b")).send({ role: "staff" });
            assert.equal(response.status, 403);
        });

        await t.test("Owner cannot leave; ownership hand-over works", async () => {
            let response = await request(app).post(`/api/businesses/${shopA}/leave`).set(as("a"));
            assert.equal(response.status, 400);

            response = await request(app).get(`/api/businesses/${shopA}/members`).set(as("a"));
            const memberB = response.body.data.members.find(m => m.user.email === emails.b);
            response = await request(app).put(`/api/businesses/${shopA}/members/${memberB.id}`).set(as("a")).send({ role: "owner" });
            assert.equal(response.status, 200);
            assert.equal(response.body.data.myRole, "admin");

            response = await request(app).get("/api/businesses").set(as("b"));
            assert.equal(response.body.data.find(b => b.id === shopA).role, "owner");
        });

        await t.test("Removed members lose access", async () => {
            let response = await request(app).get(`/api/businesses/${shopA}/members`).set(as("b"));
            const memberA = response.body.data.members.find(m => m.user.email === emails.a);
            response = await request(app).delete(`/api/businesses/${shopA}/members/${memberA.id}`).set(as("b"));
            assert.equal(response.status, 200);
            response = await request(app).get("/api/products").set(as("a", shopA));
            assert.equal(response.status, 403);
        });

        await t.test("Only the owner can delete, with the exact name", async () => {
            let response = await request(app).delete(`/api/businesses/${shopA}`).set(as("b")).send({ confirmName: "wrong" });
            assert.equal(response.status, 400);
            response = await request(app).delete(`/api/businesses/${shopA}`).set(as("b")).send({ confirmName: "Shop A" });
            assert.equal(response.status, 200);
            assert.equal(await Product.countDocuments({ business: shopA }), 0);
            assert.equal(await Membership.countDocuments({ business: shopA }), 0);
        });
    } finally {
        for (const id of businessIds) {
            await StockMovement.deleteMany({ business: id });
            await Product.deleteMany({ business: id });
            await Invitation.deleteMany({ business: id });
            await Membership.deleteMany({ business: id });
            await Business.deleteOne({ _id: id });
        }
        await User.deleteMany({ email: { $in: Object.values(emails) } });
        await mongoose.disconnect();
    }
});
