const express = require("express");
const mongoose = require("mongoose");
const Business = require("../models/Business");
const Membership = require("../models/Membership");
const Invitation = require("../models/Invitation");
const Product = require("../models/Product");
const ProductImage = require("../models/ProductImage");
const StockMovement = require("../models/StockMovement");
const User = require("../models/User");
const authMiddleware = require("../middleware/authMiddleware");
const { hasRole } = require("../middleware/businessMiddleware");

const router = express.Router();
router.use(authMiddleware);

const { ROLE_RANK } = Membership;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function send(res, status, message, data = null) {
    res.status(status).json({ success: status < 400, message, data });
}

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function handleError(res, error, fallbackMessage) {
    if (error.status) return send(res, error.status, error.message);
    if (error.name === "ValidationError" || error.name === "StrictModeError" || error.name === "CastError") {
        return send(res, 400, error.message);
    }
    if (error.code === 11000) return send(res, 409, "This already exists.");
    console.error(fallbackMessage, error);
    return send(res, 500, fallbackMessage);
}

// Load the business in :id and the current user's membership in it.
async function loadBusiness(req) {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw httpError(400, "Invalid business id");
    }
    const membership = await Membership.findOne({ business: req.params.id, user: req.user.sub });
    if (!membership) {
        throw httpError(403, "You are not a member of this business.");
    }
    const business = await Business.findById(req.params.id);
    if (!business) {
        throw httpError(404, "Business not found");
    }
    return { business, membership };
}

function needRole(membership, minimumRole) {
    if (!hasRole(membership.role, minimumRole)) {
        throw httpError(403, `Your role (${membership.role}) cannot do this. You need to be ${minimumRole} or higher.`);
    }
}

// Roles a person with `role` may give to someone else (always lower than their own).
function assignableRoles(role) {
    return Membership.ROLES.filter(r => r !== "owner" && ROLE_RANK[r] < ROLE_RANK[role]);
}

function pickBusinessFields(body) {
    const allowed = ["name", "currency"];
    const unknown = Object.keys(body || {}).filter(key => !allowed.includes(key));
    if (unknown.length > 0) {
        throw httpError(400, `Unknown field(s): ${unknown.join(", ")}`);
    }
    const fields = {};
    if (body.name !== undefined) fields.name = body.name;
    if (body.currency !== undefined) fields.currency = body.currency;
    return fields;
}

/* ------------------------------------------------------------------ */
/* Businesses                                                          */
/* ------------------------------------------------------------------ */

// GET my businesses (with my role in each)
router.get("/", async (req, res) => {
    try {
        const memberships = await Membership.find({ user: req.user.sub }).populate("business").sort({ createdAt: 1 });
        const valid = memberships.filter(m => m.business);
        const counts = await Membership.aggregate([
            { $match: { business: { $in: valid.map(m => m.business._id) } } },
            { $group: { _id: "$business", count: { $sum: 1 } } }
        ]);
        const data = valid.map(m => ({
            ...m.business.toJSON(),
            role: m.role,
            memberCount: (counts.find(c => String(c._id) === String(m.business._id)) || { count: 1 }).count
        }));
        send(res, 200, "Businesses retrieved", data);
    } catch (error) {
        handleError(res, error, "Could not load businesses");
    }
});

// POST create a business. The creator becomes the owner.
router.post("/", async (req, res) => {
    try {
        const fields = pickBusinessFields(req.body);
        const business = await Business.create({ ...fields, createdBy: req.user.sub });
        try {
            await Membership.create({ business: business._id, user: req.user.sub, role: "owner" });
        } catch (error) {
            await business.deleteOne();
            throw error;
        }
        send(res, 201, "Business created", { ...business.toJSON(), role: "owner", memberCount: 1 });
    } catch (error) {
        handleError(res, error, "Could not create business");
    }
});

// GET one business
router.get("/:id", async (req, res) => {
    try {
        const { business, membership } = await loadBusiness(req);
        send(res, 200, "Business retrieved", { ...business.toJSON(), role: membership.role });
    } catch (error) {
        handleError(res, error, "Could not load business");
    }
});

// PUT update name / currency (admin or higher)
router.put("/:id", async (req, res) => {
    try {
        const { business, membership } = await loadBusiness(req);
        needRole(membership, "admin");
        business.set(pickBusinessFields(req.body));
        await business.save();
        send(res, 200, "Business updated", { ...business.toJSON(), role: membership.role });
    } catch (error) {
        handleError(res, error, "Could not update business");
    }
});

// DELETE a business and ALL its data (owner only). Body: { confirmName }
router.delete("/:id", async (req, res) => {
    try {
        const { business, membership } = await loadBusiness(req);
        needRole(membership, "owner");
        if (!req.body || req.body.confirmName !== business.name) {
            throw httpError(400, "Type the business name exactly to confirm.");
        }
        const productIds = (await Product.find({ business: business._id }).select("_id")).map(p => p._id);
        await ProductImage.deleteMany({ product: { $in: productIds } });
        await StockMovement.deleteMany({ business: business._id });
        await Product.deleteMany({ business: business._id });
        await Invitation.deleteMany({ business: business._id });
        await Membership.deleteMany({ business: business._id });
        await business.deleteOne();
        send(res, 200, "Business deleted", { id: business.id });
    } catch (error) {
        handleError(res, error, "Could not delete business");
    }
});

// POST leave a business (not allowed for the owner)
router.post("/:id/leave", async (req, res) => {
    try {
        const { membership } = await loadBusiness(req);
        if (membership.role === "owner") {
            throw httpError(400, "The owner cannot leave. Make someone else the owner first, or delete the business.");
        }
        await membership.deleteOne();
        send(res, 200, "You left the business");
    } catch (error) {
        handleError(res, error, "Could not leave business");
    }
});

/* ------------------------------------------------------------------ */
/* Members                                                             */
/* ------------------------------------------------------------------ */

// GET members
router.get("/:id/members", async (req, res) => {
    try {
        const { business, membership } = await loadBusiness(req);
        const members = await Membership.find({ business: business._id }).populate("user", "name email");
        members.sort((a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role]);
        const myRank = ROLE_RANK[membership.role];
        send(res, 200, "Members retrieved", {
            myRole: membership.role,
            assignableRoles: assignableRoles(membership.role),
            members: members.filter(m => m.user).map(m => ({
                id: m.id,
                role: m.role,
                joinedAt: m.createdAt,
                user: { id: m.user.id, name: m.user.name, email: m.user.email },
                isMe: String(m.user._id) === String(req.user.sub),
                canManage: hasRole(membership.role, "admin") && myRank > ROLE_RANK[m.role] && String(m.user._id) !== String(req.user.sub)
            }))
        });
    } catch (error) {
        handleError(res, error, "Could not load members");
    }
});

// PUT change a member's role (admin or higher, only for people below you).
// The owner can give "owner" to someone: they hand over and become admin.
router.put("/:id/members/:memberId", async (req, res) => {
    try {
        const { business, membership } = await loadBusiness(req);
        needRole(membership, "admin");
        if (!mongoose.Types.ObjectId.isValid(req.params.memberId)) throw httpError(400, "Invalid member id");

        const target = await Membership.findOne({ _id: req.params.memberId, business: business._id });
        if (!target) throw httpError(404, "Member not found");
        if (String(target.user) === String(req.user.sub)) throw httpError(400, "You cannot change your own role.");
        if (ROLE_RANK[membership.role] <= ROLE_RANK[target.role]) throw httpError(403, `You cannot change the role of a ${target.role}.`);

        const role = req.body && req.body.role;
        if (role === "owner" && membership.role === "owner") {
            target.role = "owner";
            await target.save();
            membership.role = "admin";
            await membership.save();
            return send(res, 200, "Ownership handed over. You are now an admin.", { myRole: "admin" });
        }
        if (!assignableRoles(membership.role).includes(role)) {
            throw httpError(403, `You can only give these roles: ${assignableRoles(membership.role).join(", ")}`);
        }
        target.role = role;
        await target.save();
        send(res, 200, "Role updated", { myRole: membership.role });
    } catch (error) {
        handleError(res, error, "Could not change role");
    }
});

// DELETE remove a member (admin or higher, only people below you)
router.delete("/:id/members/:memberId", async (req, res) => {
    try {
        const { business, membership } = await loadBusiness(req);
        needRole(membership, "admin");
        if (!mongoose.Types.ObjectId.isValid(req.params.memberId)) throw httpError(400, "Invalid member id");

        const target = await Membership.findOne({ _id: req.params.memberId, business: business._id });
        if (!target) throw httpError(404, "Member not found");
        if (String(target.user) === String(req.user.sub)) throw httpError(400, "Use \"Leave business\" instead.");
        if (ROLE_RANK[membership.role] <= ROLE_RANK[target.role]) throw httpError(403, `You cannot remove a ${target.role}.`);

        await target.deleteOne();
        send(res, 200, "Member removed");
    } catch (error) {
        handleError(res, error, "Could not remove member");
    }
});

/* ------------------------------------------------------------------ */
/* Invitations sent by this business                                  */
/* ------------------------------------------------------------------ */

// GET pending invitations (admin or higher)
router.get("/:id/invitations", async (req, res) => {
    try {
        const { business, membership } = await loadBusiness(req);
        needRole(membership, "admin");
        const invitations = await Invitation.find({ business: business._id, status: "pending", expiresAt: { $gt: new Date() } })
            .populate("invitedBy", "name")
            .sort({ createdAt: -1 });
        send(res, 200, "Invitations retrieved", invitations);
    } catch (error) {
        handleError(res, error, "Could not load invitations");
    }
});

// POST invite someone by email (admin or higher). Body: { email, role }
router.post("/:id/invitations", async (req, res) => {
    try {
        const { business, membership } = await loadBusiness(req);
        needRole(membership, "admin");

        const email = typeof (req.body && req.body.email) === "string" ? req.body.email.trim().toLowerCase() : "";
        const role = req.body && req.body.role;
        if (!assignableRoles(membership.role).includes(role)) {
            throw httpError(403, `You can only invite: ${assignableRoles(membership.role).join(", ")}`);
        }

        const existingUser = await User.findOne({ email });
        if (existingUser && await Membership.exists({ business: business._id, user: existingUser._id })) {
            throw httpError(409, `${email} is already a member.`);
        }
        if (await Invitation.exists({ business: business._id, email, status: "pending", expiresAt: { $gt: new Date() } })) {
            throw httpError(409, `${email} already has a pending invitation.`);
        }

        const invitation = await Invitation.create({ business: business._id, email, role, invitedBy: req.user.sub });
        send(res, 201, existingUser
            ? "Invitation sent. They will see it when they log in."
            : "Invitation saved. They will see it after they register with this email.", invitation);
    } catch (error) {
        handleError(res, error, "Could not create invitation");
    }
});

// DELETE cancel an invitation (admin or higher)
router.delete("/:id/invitations/:invitationId", async (req, res) => {
    try {
        const { business, membership } = await loadBusiness(req);
        needRole(membership, "admin");
        if (!mongoose.Types.ObjectId.isValid(req.params.invitationId)) throw httpError(400, "Invalid invitation id");
        const invitation = await Invitation.findOne({ _id: req.params.invitationId, business: business._id, status: "pending" });
        if (!invitation) throw httpError(404, "Invitation not found");
        invitation.status = "cancelled";
        await invitation.save();
        send(res, 200, "Invitation cancelled");
    } catch (error) {
        handleError(res, error, "Could not cancel invitation");
    }
});

module.exports = router;
