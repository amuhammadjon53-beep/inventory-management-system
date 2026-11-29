// One-time move of products made BEFORE businesses existed into a business.
//
// Usage (from the backend folder):
//   node -r dotenv/config scripts/migrate-to-businesses.js owner@email.com "My Shop"
//
// - The email must belong to an existing account. That person becomes the owner.
// - If they already own a business, that one is used (the name is ignored).
// - Only products / stock movements WITHOUT a business are moved. Running it twice is safe.
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Business = require("../models/Business");
const Membership = require("../models/Membership");
const Product = require("../models/Product");
const StockMovement = require("../models/StockMovement");

async function main() {
    const email = (process.argv[2] || "").trim().toLowerCase();
    const name = process.argv[3] || "My Business";
    if (!email) {
        console.log("Usage: node -r dotenv/config scripts/migrate-to-businesses.js owner@email.com \"Business name\"");
        process.exit(1);
    }

    await connectDB();
    const user = await User.findOne({ email });
    if (!user) throw new Error(`No account with email ${email}. Register it in the app first.`);

    let membership = await Membership.findOne({ user: user._id, role: "owner" });
    let business;
    if (membership) {
        business = await Business.findById(membership.business);
        console.log(`Using existing business "${business.name}"`);
    } else {
        business = await Business.create({ name, createdBy: user._id });
        membership = await Membership.create({ business: business._id, user: user._id, role: "owner" });
        console.log(`Created business "${business.name}" owned by ${email}`);
    }

    const noBusiness = { $or: [{ business: { $exists: false } }, { business: null }] };
    const products = await Product.updateMany(noBusiness, { $set: { business: business._id } });
    const moves = await StockMovement.updateMany(noBusiness, { $set: { business: business._id } });

    console.log(`Moved ${products.modifiedCount} product(s) and ${moves.modifiedCount} stock movement(s) into "${business.name}".`);
    await mongoose.disconnect();
}

main().catch(async (error) => {
    console.error("Migration failed:", error.message);
    await mongoose.disconnect();
    process.exit(1);
});
