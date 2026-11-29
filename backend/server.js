
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const connectDB = require("./config/db");

const app = express();
const PORT = 3000;

const productRoutes = require("./routes/productRoutes");
const movementRoutes = require("./routes/movementRoutes");
const businessRoutes = require("./routes/businessRoutes");
const invitationRoutes = require("./routes/invitationRoutes");
const authRoutes = require("./routes/authRoutes");

app.use(cors());
// 4 MB so product photos (max 2 MB, sent as base64) fit in the request body.
app.use(express.json({ limit: "4mb" }));

app.get("/", (req, res) => {
    res.send("Inventory Management System API is running!");
});

app.use("/api/products", productRoutes);
app.use("/api/movements", movementRoutes);
app.use("/api/businesses", businessRoutes);
app.use("/api/invitations", invitationRoutes);
app.use("/api/auth", authRoutes);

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

            app.listen(PORT, () => {
                console.log(`Server is running on http://localhost:${PORT}`);
            });
        } catch (error) {
            console.error("Failed to connect to MongoDB:", error.message);
            process.exit(1);
        }
    }

    startServer();
}
