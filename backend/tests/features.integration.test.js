// Integration tests for: delete/restore, product photos, stock movements, activity.
// Runs only when TEST_MONGODB_URI points at the isolated test database, like the other live tests.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");
const request = require("supertest");

const app = require("../server");
const connectDB = require("../config/db");
const User = require("../models/User");
const Product = require("../models/Product");
const ProductImage = require("../models/ProductImage");
const StockMovement = require("../models/StockMovement");

const testUri = process.env.TEST_MONGODB_URI;

// Smallest valid JPEG header + data, enough for the magic-byte check.
const tinyJpeg = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9]).toString("base64");

test("Photos, stock movements and delete/restore", {
    skip: !testUri && "Set TEST_MONGODB_URI to the isolated test database",
    timeout: 60000
}, async (t) => {
    assert.equal(new URL(testUri).pathname.slice(1), "inventory_management_test",
        "Tests must use the isolated test database");
    assert.ok(process.env.JWT_SECRET, "JWT_SECRET must be configured");

    await connectDB(testUri);

    const email = `features-test-${randomUUID()}@example.com`;
    let token;
    let productId;
    let businessId;
    const auth = () => ({ Authorization: `Bearer ${token}`, "X-Business-Id": businessId });

    try {
        const registered = await request(app).post("/api/auth/register")
            .send({ name: "Feature Tester", email, password: "TestPassword123!" });
        assert.equal(registered.status, 201);
        token = registered.body.token;

        const business = await request(app).post("/api/businesses")
            .set({ Authorization: `Bearer ${token}` }).send({ name: "Feature Test Shop" });
        assert.equal(business.status, 201);
        businessId = business.body.data.id;

        await t.test("Create product records initial stock", async () => {
            const response = await request(app).post("/api/products").set(auth())
                .send({ name: `Tissue ${randomUUID()}`, category: "Supplies", price: 1500.5, quantity: 10, lowStock: 3, sku: "mim-001", description: "Box of 10", location: "  Shelf A3 " });
            assert.equal(response.status, 201);
            assert.equal(response.body.data.sku, "MIM-001");
            assert.equal(response.body.data.location, "Shelf A3");
            assert.equal(response.body.data.hasImage, false);
            productId = response.body.data.id;

            const moves = await StockMovement.find({ product: productId });
            assert.equal(moves.length, 1);
            assert.equal(moves[0].type, "IN");
            assert.equal(moves[0].quantityAfter, 10);
        });

        await t.test("Reject unknown fields on create", async () => {
            const response = await request(app).post("/api/products").set(auth())
                .send({ name: "X", category: "General", price: 1, quantity: 1, thumbnail: "hack" });
            assert.equal(response.status, 400);
            assert.equal(response.body.success, false);
        });

        await t.test("Stock out reduces quantity and is logged", async () => {
            const response = await request(app).post(`/api/products/${productId}/stock`).set(auth())
                .send({ type: "OUT", quantity: 4, reason: "Sold", note: "Invoice 12" });
            assert.equal(response.status, 201);
            assert.equal(response.body.data.product.quantity, 6);
            assert.equal(response.body.data.movement.quantityBefore, 10);
            assert.equal(response.body.data.movement.quantityAfter, 6);
        });

        await t.test("Stock out cannot go below zero", async () => {
            const response = await request(app).post(`/api/products/${productId}/stock`).set(auth())
                .send({ type: "OUT", quantity: 99 });
            assert.equal(response.status, 400);
            assert.equal((await Product.findById(productId)).quantity, 6);
        });

        await t.test("Stock in and adjust", async () => {
            let response = await request(app).post(`/api/products/${productId}/stock`).set(auth())
                .send({ type: "IN", quantity: 5 });
            assert.equal(response.body.data.product.quantity, 11);
            response = await request(app).post(`/api/products/${productId}/stock`).set(auth())
                .send({ type: "ADJUST", quantity: 7, reason: "Stock count" });
            assert.equal(response.body.data.product.quantity, 7);
        });

        await t.test("Invalid stock requests are rejected", async () => {
            for (const body of [{ type: "STEAL", quantity: 1 }, { type: "IN", quantity: -1 }, { type: "IN", quantity: 1.5 }, { type: "IN", quantity: 0 }]) {
                const response = await request(app).post(`/api/products/${productId}/stock`).set(auth()).send(body);
                assert.equal(response.status, 400, JSON.stringify(body));
            }
        });

        await t.test("Editing quantity in the form is logged as ADJUST", async () => {
            const product = await Product.findById(productId);
            const response = await request(app).put(`/api/products/${productId}`).set(auth())
                .send({ name: product.name, category: "Supplies", price: 1500.5, quantity: 9, lowStock: 3 });
            assert.equal(response.status, 200);
            const latest = await StockMovement.findOne({ product: productId }).sort({ createdAt: -1 });
            assert.equal(latest.type, "ADJUST");
            assert.equal(latest.quantityAfter, 9);
        });

        await t.test("Movement history for product and activity feed", async () => {
            let response = await request(app).get(`/api/products/${productId}/movements`).set(auth());
            assert.equal(response.status, 200);
            assert.equal(response.body.data.length, 5);
            assert.equal(response.body.data[0].user.name, "Feature Tester");

            response = await request(app).get("/api/movements?type=OUT&limit=500").set(auth());
            assert.equal(response.status, 200);
            assert.ok(response.body.data.every(move => move.type === "OUT"));

            response = await request(app).get("/api/movements?type=NOPE").set(auth());
            assert.equal(response.status, 400);
        });

        await t.test("Upload, read and remove a photo", async () => {
            let response = await request(app).put(`/api/products/${productId}/image`).set(auth())
                .send({ image: tinyJpeg, thumbnail: tinyJpeg });
            assert.equal(response.status, 200);
            assert.equal(response.body.data.hasImage, true);
            assert.equal(response.body.data.thumbnail, tinyJpeg);

            response = await request(app).get(`/api/products/${productId}/image`).set(auth());
            assert.equal(response.status, 200);
            assert.equal(response.body.data.image, tinyJpeg);

            response = await request(app).delete(`/api/products/${productId}/image`).set(auth());
            assert.equal(response.status, 200);
            assert.equal(response.body.data.hasImage, false);
            assert.equal(await ProductImage.countDocuments({ product: productId }), 0);
        });

        await t.test("Reject fake or wrong image data", async () => {
            const fakePng = "data:image/png;base64," + Buffer.from("not really a png").toString("base64");
            for (const image of ["hello", "data:text/html;base64,PGgxPg==", fakePng]) {
                const response = await request(app).put(`/api/products/${productId}/image`).set(auth())
                    .send({ image, thumbnail: tinyJpeg });
                assert.equal(response.status, 400, image.slice(0, 30));
            }
        });

        await t.test("Delete hides the product and restore brings it back", async () => {
            let response = await request(app).delete(`/api/products/${productId}`).set(auth());
            assert.equal(response.status, 200);

            response = await request(app).get("/api/products").set(auth());
            assert.ok(!response.body.data.some(p => p.id === productId));

            response = await request(app).post(`/api/products/${productId}/restore`).set(auth());
            assert.equal(response.status, 200);

            response = await request(app).get("/api/products").set(auth());
            assert.ok(response.body.data.some(p => p.id === productId));
        });

        await t.test("Profile: read, update and change password", async () => {
            let response = await request(app).get("/api/auth/me").set(auth());
            assert.equal(response.status, 200);
            assert.equal(response.body.data.email, email);
            assert.equal(response.body.data.password, undefined);

            response = await request(app).get("/api/auth/me");
            assert.equal(response.status, 401);

            response = await request(app).put("/api/auth/me").set(auth()).send({ name: "Renamed Tester" });
            assert.equal(response.status, 200);
            assert.equal(response.body.data.name, "Renamed Tester");

            response = await request(app).put("/api/auth/me").set(auth()).send({ password: "sneaky" });
            assert.equal(response.status, 400);

            response = await request(app).put("/api/auth/password").set(auth())
                .send({ currentPassword: "WrongPassword123!", newPassword: "AnotherPassword456!" });
            assert.equal(response.status, 400);

            response = await request(app).put("/api/auth/password").set(auth())
                .send({ currentPassword: "TestPassword123!", newPassword: "short" });
            assert.equal(response.status, 400);

            response = await request(app).put("/api/auth/password").set(auth())
                .send({ currentPassword: "TestPassword123!", newPassword: "AnotherPassword456!" });
            assert.equal(response.status, 200);
            const oldToken = token;
            token = response.body.token; // a password change gives this device a fresh token

            // The old token (other devices) no longer works.
            response = await request(app).get("/api/auth/me").set({ Authorization: `Bearer ${oldToken}` });
            assert.equal(response.status, 401);

            response = await request(app).post("/api/auth/login").send({ email, password: "AnotherPassword456!" });
            assert.equal(response.status, 200);
        });

        await t.test("Invalid and missing ids return clean errors", async () => {
            let response = await request(app).delete("/api/products/not-an-id").set(auth());
            assert.equal(response.status, 400);
            response = await request(app).delete(`/api/products/${new mongoose.Types.ObjectId()}`).set(auth());
            assert.equal(response.status, 404);
        });
    } finally {
        if (businessId) {
            const Business = require("../models/Business");
            const Membership = require("../models/Membership");
            await Membership.deleteMany({ business: businessId });
            await Business.deleteOne({ _id: businessId });
        }
        if (productId) {
            await StockMovement.deleteMany({ product: productId });
            await ProductImage.deleteMany({ product: productId });
            await Product.deleteOne({ _id: productId });
        }
        // User writes are blocked except through documents, so delete through the model.
        await User.deleteOne({ email });
        await mongoose.disconnect();
    }
});
