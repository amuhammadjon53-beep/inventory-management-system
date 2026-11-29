const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const { loginLimiter, registerLimiter, forgotLimiter, forgotIpLimiter, resetLimiter } = require("../middleware/security");

const router = express.Router();

const {
    register,
    login,
    getMe,
    updateMe,
    changePassword,
    forgotPassword,
    resetPassword
} = require("../controllers/authController");

// POST /api/auth/register
router.post("/register", registerLimiter, register);

// POST /api/auth/login
router.post("/login", loginLimiter, login);

// POST /api/auth/forgot-password   { email }
router.post("/forgot-password", forgotIpLimiter, forgotLimiter, forgotPassword);

// POST /api/auth/reset-password   { token, password }
router.post("/reset-password", resetLimiter, resetPassword);

// Profile (needs a token)
// GET /api/auth/me
router.get("/me", authMiddleware, getMe);

// PUT /api/auth/me   { name, email }
router.put("/me", authMiddleware, updateMe);

// PUT /api/auth/password   { currentPassword, newPassword }
router.put("/password", authMiddleware, loginLimiter, changePassword);

module.exports = router;
