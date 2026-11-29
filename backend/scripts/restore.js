// Restores a backup made with "npm run backup".
//   npm run restore -- backups/2026-11-29T10-00-00 --yes
// WARNING: every collection in the backup is EMPTIED first and replaced by the backup.
const fs = require("node:fs");
const path = require("node:path");
const mongoose = require("mongoose");
const connectDB = require("../config/db");

const { EJSON } = mongoose.mongo.BSON;

async function main() {
    const folderArg = process.argv[2];
    if (!folderArg || !process.argv.includes("--yes")) {
        console.log("Usage: npm run restore -- backups/<folder> --yes");
        console.log("This REPLACES the current data with the backup. Add --yes to confirm.");
        process.exit(1);
    }
    const folder = path.resolve(folderArg);
    const files = fs.readdirSync(folder).filter(f => f.endsWith(".json"));
    if (files.length === 0) throw new Error("No .json files in " + folder);

    await connectDB();
    const db = mongoose.connection.db;
    console.log(`Restoring into database "${db.databaseName}"...`);
    for (const file of files) {
        const name = path.basename(file, ".json");
        const docs = EJSON.parse(fs.readFileSync(path.join(folder, file), "utf8"), { relaxed: false });
        await db.collection(name).deleteMany({});
        if (docs.length) await db.collection(name).insertMany(docs);
        console.log(`  ${name}: ${docs.length} document(s)`);
    }
    console.log("Restore finished.");
    await mongoose.disconnect();
}

main().catch(async (error) => {
    console.error("Restore failed:", error.message);
    await mongoose.disconnect();
    process.exit(1);
});
