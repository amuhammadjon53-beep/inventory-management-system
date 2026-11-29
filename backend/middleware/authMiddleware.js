const jwt = require("jsonwebtoken");
const User = require("../models/User");

// Checks "Authorization: Bearer <token>" and sets req.user = { sub: userId, ... }.
// Also rejects tokens of deleted users and tokens issued before the last password change.
async function authMiddleware(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
            success: false,
            message: "Access denied. Authentication token required."
        });
    }

    const token = authHeader.split(" ")[1];

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Invalid or expired authentication token."
        });
    }

    try {
        const user = await User.findById(decoded.sub).select("+passwordChangedAt");
        if (!user) {
            return res.status(401).json({ success: false, message: "This account no longer exists." });
        }
        if (user.passwordChangedAt && decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
            return res.status(401).json({ success: false, message: "Your password was changed. Please log in again." });
        }
    } catch (error) {
        console.error("Auth check error:", error.message);
        return res.status(500).json({ success: false, message: "Could not check your login." });
    }

    req.user = decoded;
    next();
}

module.exports = authMiddleware;
