// Invitations sent TO the logged-in user (matched by their email).
const express = require("express");
const mongoose = require("mongoose");
const Invitation = require("../models/Invitation");
const Membership = require("../models/Membership");
const User = require("../models/User");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();
router.use(authMiddleware);

function send(res, status, message, data = null) {
    res.status(status).json({ success: status < 400, message, data });
}

async function currentEmail(req) {
    const user = await User.findById(req.user.sub);
    return user ? user.email : null;
}

async function findMyInvitation(req) {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return { status: 400, message: "Invalid invitation id" };
    const email = await currentEmail(req);
    const invitation = await Invitation.findOne({ _id: req.params.id, email, status: "pending" });
    if (!invitation) return { status: 404, message: "Invitation not found" };
    if (invitation.expiresAt <= new Date()) return { status: 400, message: "This invitation has expired. Ask for a new one." };
    return { invitation };
}

// GET my pending invitations
router.get("/mine", async (req, res) => {
    try {
        const email = await currentEmail(req);
        const invitations = await Invitation.find({ email, status: "pending", expiresAt: { $gt: new Date() } })
            .populate("business", "name")
            .populate("invitedBy", "name")
            .sort({ createdAt: -1 });
        send(res, 200, "Invitations retrieved", invitations.filter(i => i.business));
    } catch (error) {
        console.error("My invitations error:", error);
        send(res, 500, "Could not load invitations");
    }
});

// POST accept
router.post("/:id/accept", async (req, res) => {
    try {
        const found = await findMyInvitation(req);
        if (!found.invitation) return send(res, found.status, found.message);
        const invitation = found.invitation;

        const already = await Membership.findOne({ business: invitation.business, user: req.user.sub });
        if (!already) {
            await Membership.create({ business: invitation.business, user: req.user.sub, role: invitation.role });
        }
        invitation.status = "accepted";
        await invitation.save();
        send(res, 200, "You joined the business", { businessId: invitation.business.toString(), role: already ? already.role : invitation.role });
    } catch (error) {
        console.error("Accept invitation error:", error);
        send(res, 500, "Could not accept invitation");
    }
});

// POST decline
router.post("/:id/decline", async (req, res) => {
    try {
        const found = await findMyInvitation(req);
        if (!found.invitation) return send(res, found.status, found.message);
        found.invitation.status = "declined";
        await found.invitation.save();
        send(res, 200, "Invitation declined");
    } catch (error) {
        console.error("Decline invitation error:", error);
        send(res, 500, "Could not decline invitation");
    }
});

module.exports = router;
