const mongoose = require("mongoose");
const Membership = require("../models/Membership");

const { ROLE_RANK } = Membership;

// Every inventory request must say which business it is for, using the header:
//     X-Business-Id: <business id>
// We check that the logged-in user is a member of that business, then set
//     req.businessId  - the business id (use it in EVERY database query)
//     req.role        - the user's role in that business
// Use after authMiddleware.
async function requireBusiness(req, res, next) {
    try {
        const businessId = req.get("X-Business-Id");

        if (!businessId || !mongoose.Types.ObjectId.isValid(businessId)) {
            return res.status(400).json({
                success: false,
                message: "Choose a business first (X-Business-Id header is missing or invalid).",
                data: null
            });
        }

        const membership = await Membership.findOne({ business: businessId, user: req.user.sub });

        if (!membership) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this business.",
                data: null
            });
        }

        req.businessId = membership.business;
        req.role = membership.role;
        req.membership = membership;
        next();
    } catch (error) {
        console.error("Business check error:", error);
        res.status(500).json({ success: false, message: "Could not check your business access.", data: null });
    }
}

function hasRole(role, minimumRole) {
    return (ROLE_RANK[role] || 0) >= ROLE_RANK[minimumRole];
}

// Use after requireBusiness, e.g. requireRole("manager")
function requireRole(minimumRole) {
    return function (req, res, next) {
        if (!hasRole(req.role, minimumRole)) {
            return res.status(403).json({
                success: false,
                message: `Your role (${req.role}) cannot do this. You need to be ${minimumRole} or higher.`,
                data: null
            });
        }
        next();
    };
}

module.exports = { requireBusiness, requireRole, hasRole };
