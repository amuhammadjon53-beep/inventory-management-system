// Saves every collection to backend/backups/<date-time>/<collection>.json
//   npm run backup
// Uses Extended JSON so ids, dates, prices and photos come back exactly the same.
const fs = require("node:fs");
const path = require("node:path");
const mongoose = require("mongoose");
const connectDB = require("../config/db");

const { EJSON } = mongoose.mongo.BSON;

async function main() {
    await connectDB();
    const db = mongoose.connection.db;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const folder = path.join(__dirname, "..", "backups", stamp);
    fs.mkdirSync(folder, { recursive: true });

    const collections = await db.listCollections({}, { nameOnly: true }).toArray();
    for (const { name } of collections) {
        if (name.startsWith("system.")) continue;
        const docs = await db.collection(name).find({}).toArray();
        fs.writeFileSync(path.join(folder, name + ".json"), EJSON.stringify(docs, null, 0, { relaxed: false }));
        console.log(`  ${name}: ${docs.length} document(s)`);
    }
    console.log(`Backup saved to ${folder}`);
    await mongoose.disconnect();
}

main().catch(async (error) => {
    console.error("Backup failed:", error.message);
    await mongoose.disconnect();
    process.exit(1);
});
