const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

const {
    register,
    login,
    getMe,
    updateMe,
    changePassword
} = require("../controllers/authController");

// POST /api/auth/register
router.post("/register", register);

// POST /api/auth/login
router.post("/login", login);

// Profile (needs a token)
// GET /api/auth/me
router.get("/me", authMiddleware, getMe);

// PUT /api/auth/me   { name, email }
router.put("/me", authMiddleware, updateMe);

// PUT /api/auth/password   { currentPassword, newPassword }
router.put("/password", authMiddleware, changePassword);

module.exports = router;
