
const User = require("../models/User");
const jwt = require("jsonwebtoken");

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



        const token = jwt.sign(
            { sub: user._id.toString() },
            process.env.JWT_SECRET,
            { expiresIn: "1h" }
        );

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

        const token = jwt.sign(
            { sub: user._id.toString() },
            process.env.JWT_SECRET,
            { expiresIn: "1h" }
        );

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

        return res.status(200).json({ success: true, message: "Password changed.", data: null });
    } catch (error) {
        if (error.name === "ValidationError" || error instanceof TypeError) {
            return res.status(400).json({ success: false, message: error.message, data: null });
        }
        console.error("Change password error:", error.message);
        return res.status(500).json({ success: false, message: "Could not change password.", data: null });
    }
}

module.exports = { register, login, getMe, updateMe, changePassword };
