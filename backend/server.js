
require("dotenv").config();

const path = require("node:path");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const { securityHeaders, pageSecurityPolicy } = require("./middleware/security");

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Hosting services (Render, Railway...) sit behind a proxy; this makes req.ip the real visitor IP.
if (process.env.TRUST_PROXY) {
    app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);
}
app.disable("x-powered-by");

const productRoutes = require("./routes/productRoutes");
const movementRoutes = require("./routes/movementRoutes");
const businessRoutes = require("./routes/businessRoutes");
const invitationRoutes = require("./routes/invitationRoutes");
const authRoutes = require("./routes/authRoutes");

app.use(securityHeaders);

// CORS_ORIGINS = comma-separated list of websites allowed to call the API, e.g. "https://stockwise.kz".
// Not set = allow all (fine for development). Not needed at all when the website is served by this server.
const allowedOrigins = (process.env.CORS_ORIGINS || "").split(",").map(o => o.trim()).filter(Boolean);
app.use(cors(allowedOrigins.length ? { origin: allowedOrigins } : {}));
// 4 MB so product photos (max 2 MB, sent as base64) fit in the request body.
app.use(express.json({ limit: "4mb" }));

// Health check for hosting services and uptime monitors.
app.get("/api/health", (req, res) => {
    const dbConnected = mongoose.connection.readyState === 1;
    res.status(dbConnected ? 200 : 503).json({
        success: dbConnected,
        message: dbConnected ? "OK" : "Database not connected",
        data: { uptimeSeconds: Math.round(process.uptime()) }
    });
});

app.use("/api/products", productRoutes);
app.use("/api/movements", movementRoutes);
app.use("/api/businesses", businessRoutes);
app.use("/api/invitations", invitationRoutes);
app.use("/api/auth", authRoutes);

// Unknown /api/... routes return JSON instead of a web page.
app.use("/api", (req, res) => {
    res.status(404).json({ success: false, message: "API route not found", data: null });
});

// The website itself: open http://localhost:3000 (or your domain) to use StockWise.
const FRONTEND_DIR = path.join(__dirname, "..", "Frontend");
app.use(pageSecurityPolicy, express.static(FRONTEND_DIR, { index: "InventoryManagement.html", maxAge: "1h" }));

// A request body that is too big (for example a huge photo) or is not valid JSON.
app.use((error, req, res, next) => {
    if (error.type === "entity.too.large") {
        return res.status(413).json({ success: false, message: "Request is too large (max 4 MB)", data: null });
    }
    if (error.type === "entity.parse.failed") {
        return res.status(400).json({ success: false, message: "Request body is not valid JSON", data: null });
    }
    console.error("Unhandled error:", error);
    res.status(500).json({ success: false, message: "Something went wrong", data: null });
});

// Export the app so Supertest can test it.
module.exports = app;

// Start the server only when this file is run directly.
if (require.main === module) {
    async function startServer() {
        try {
            await connectDB();
            console.log("MongoDB connected successfully!");

            if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
                console.warn("WARNING: JWT_SECRET is missing or shorter than 32 characters. Use a long random value in production.");
            }
            app.listen(PORT, () => {
                console.log(`Server is running on http://localhost:${PORT}`);
                console.log(`Open the website: http://localhost:${PORT}`);
            });
        } catch (error) {
            console.error("Failed to connect to MongoDB:", error.message);
            process.exit(1);
        }
    }

    startServer();
}
