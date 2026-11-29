
const crypto = require("node:crypto");
const User = require("../models/User");
const PasswordReset = require("../models/PasswordReset");
const { sendEmail } = require("../utils/mailer");
const jwt = require("jsonwebtoken");

// How long a login lasts. Change with JWT_EXPIRES_IN in .env (e.g. "12h", "7d", "30d").
const TOKEN_LIFETIME = process.env.JWT_EXPIRES_IN || "7d";
const RESET_MINUTES = 30;

function createToken(user) {
    return jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: TOKEN_LIFETIME });
}

function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

// REGISTER a new user
async function register(req, res) {
    try {
        const { name, email, password } = req.body;

        if (
            typeof name !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "Name, email and password are required."
            });
        }

        if (!process.env.JWT_SECRET) {
            throw new Error("JWT_SECRET is not configured.");
        }
        const user = await User.create({
            name,
            email,
            password
        });



        const token = createToken(user);

        return res.status(201).json({
            success: true,
            message: "User registered successfully.",
            token,
            data: user
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Email is already registered."
            });
        }

        if (error.name === "ValidationError" || error instanceof TypeError) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        console.error("Registration error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Registration failed."
        });
    }
}

// LOGIN an existing user
async function login(req, res) {
    try {
        const { email, password } = req.body;

        if (
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required."
            });
        }

        if (!process.env.JWT_SECRET) {
            throw new Error("JWT_SECRET is not configured.");
        }

        const user = await User.findOne({
            email: email.trim().toLowerCase()
        }).select("+password");

        if (!user || !(await user.comparePassword(password))) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        const token = createToken(user);

        return res.status(200).json({
            success: true,
            message: "Login successful.",
            token,
            data: user
        });

    } catch (error) {
        console.error("Login error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Login failed."
        });
    }
}

// GET the logged-in user's profile
async function getMe(req, res) {
    try {
        const user = await User.findById(req.user.sub);
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found.", data: null });
        }
        return res.status(200).json({ success: true, message: "Profile retrieved.", data: user });
    } catch (error) {
        console.error("Get profile error:", error.message);
        return res.status(500).json({ success: false, message: "Could not load profile.", data: null });
    }
}

// PUT update name and/or email
async function updateMe(req, res) {
    try {
        const { name, email } = req.body || {};
        const allowed = ["name", "email"];
        const unknown = Object.keys(req.body || {}).filter(key => !allowed.includes(key));
        if (unknown.length > 0) {
            return res.status(400).json({ success: false, message: `Unknown field(s): ${unknown.join(", ")}`, data: null });
        }
        if ((name !== undefined && typeof name !== "string") || (email !== undefined && typeof email !== "string")) {
            return res.status(400).json({ success: false, message: "Name and email must be text.", data: null });
        }

        // Load with the password hash so validation of the whole document passes.
        // (The User model only allows writes through document.save().)
        const user = await User.findById(req.user.sub).select("+password");
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found.", data: null });
        }
        if (name !== undefined) user.name = name;
        if (email !== undefined) user.email = email;
        await user.save();

        return res.status(200).json({ success: true, message: "Profile updated.", data: user });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ success: false, message: "Email is already registered.", data: null });
        }
        if (error.name === "ValidationError" || error instanceof TypeError) {
            return res.status(400).json({ success: false, message: error.message, data: null });
        }
        console.error("Update profile error:", error.message);
        return res.status(500).json({ success: false, message: "Could not update profile.", data: null });
    }
}

// PUT change password (needs the current password)
async function changePassword(req, res) {
    try {
        const { currentPassword, newPassword } = req.body || {};
        if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
            return res.status(400).json({ success: false, message: "Current and new password are required.", data: null });
        }

        const user = await User.findById(req.user.sub).select("+password");
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found.", data: null });
        }
        if (!(await user.comparePassword(currentPassword))) {
            return res.status(400).json({ success: false, message: "Current password is wrong.", data: null });
        }

        user.password = newPassword; // hashed by the pre("save") hook
        await user.save();

        // Changing the password logs out every other device, so give this one a fresh token.
        return res.status(200).json({ success: true, message: "Password changed.", token: createToken(user), data: null });
    } catch (error) {
        if (error.name === "ValidationError" || error instanceof TypeError) {
            return res.status(400).json({ success: false, message: error.message, data: null });
        }
        console.error("Change password error:", error.message);
        return res.status(500).json({ success: false, message: "Could not change password.", data: null });
    }
}

// POST forgot password: email a one-time reset link.
// Always answers the same way, so nobody can find out which emails have accounts.
async function forgotPassword(req, res) {
    const answer = { success: true, message: "If an account exists for this email, a reset link has been sent.", data: null };
    try {
        const email = typeof (req.body && req.body.email) === "string" ? req.body.email.trim().toLowerCase() : "";
        if (!email) {
            return res.status(400).json({ success: false, message: "Please enter your email.", data: null });
        }
        const user = await User.findOne({ email });
        if (!user) {
            return res.status(200).json(answer);
        }

        await PasswordReset.deleteMany({ user: user._id, usedAt: null });
        const token = crypto.randomBytes(32).toString("hex");
        await PasswordReset.create({
            user: user._id,
            tokenHash: hashToken(token),
            expiresAt: new Date(Date.now() + RESET_MINUTES * 60 * 1000)
        });

        const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
        const link = `${appUrl}/?reset=${token}`;
        await sendEmail({
            to: user.email,
            subject: "Reset your StockWise password",
            text: `Hi ${user.name},\n\nSomeone asked to reset the password for your StockWise account.\n` +
                `Open this link within ${RESET_MINUTES} minutes to choose a new password:\n\n${link}\n\n` +
                "If it was not you, ignore this email. Your password stays the same.",
            html: `<p>Hi ${escapeHtml(user.name)},</p><p>Someone asked to reset the password for your StockWise account.</p>` +
                `<p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#6d28d9;color:#fff;border-radius:10px;text-decoration:none">Choose a new password</a></p>` +
                `<p>The link works for ${RESET_MINUTES} minutes. If it was not you, ignore this email.</p>`
        });

        return res.status(200).json(answer);
    } catch (error) {
        console.error("Forgot password error:", error.message);
        return res.status(500).json({ success: false, message: "Could not send the reset email. Try again later.", data: null });
    }
}

// POST reset password with the token from the email.  Body: { token, password }
async function resetPassword(req, res) {
    try {
        const { token, password } = req.body || {};
        if (typeof token !== "string" || typeof password !== "string") {
            return res.status(400).json({ success: false, message: "Token and new password are required.", data: null });
        }
        const reset = await PasswordReset.findOne({ tokenHash: hashToken(token), usedAt: null, expiresAt: { $gt: new Date() } });
        if (!reset) {
            return res.status(400).json({ success: false, message: "This reset link is invalid or has expired. Ask for a new one.", data: null });
        }
        const user = await User.findById(reset.user).select("+password");
        if (!user) {
            return res.status(400).json({ success: false, message: "This reset link is invalid or has expired.", data: null });
        }

        user.password = password; // validated (12+ characters) and hashed on save
        await user.save();

        reset.usedAt = new Date();
        await reset.save();
        await PasswordReset.deleteMany({ user: user._id, usedAt: null });

        return res.status(200).json({ success: true, message: "Password changed. You can log in now.", data: null });
    } catch (error) {
        if (error.name === "ValidationError" || error instanceof TypeError) {
            return res.status(400).json({ success: false, message: error.message, data: null });
        }
        console.error("Reset password error:", error.message);
        return res.status(500).json({ success: false, message: "Could not reset the password.", data: null });
    }
}

function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

module.exports = { register, login, getMe, updateMe, changePassword, forgotPassword, resetPassword };
