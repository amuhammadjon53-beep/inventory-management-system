const express = require("express");
const StockMovement = require("../models/StockMovement");
const authMiddleware = require("../middleware/authMiddleware");
const { requireBusiness } = require("../middleware/businessMiddleware");

const router = express.Router();
router.use(authMiddleware, requireBusiness);

// GET recent stock movements for this business (Activity page)
// Query: ?type=IN|OUT|ADJUST&limit=50
router.get("/", async (req, res) => {
    try {
        const filter = { business: req.businessId };
        if (req.query.type) {
            if (!StockMovement.MOVEMENT_TYPES.includes(req.query.type)) {
                return res.status(400).json({
                    success: false,
                    message: "Type must be IN, OUT or ADJUST",
                    data: null
                });
            }
            filter.type = req.query.type;
        }

        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 500);

        const movements = await StockMovement.find(filter)
            .populate("user", "name")
            .sort({ createdAt: -1 })
            .limit(limit);

        res.json({
            success: true,
            message: "Movements retrieved successfully",
            data: movements
        });
    } catch (error) {
        console.error("GET movements error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to retrieve movements",
            data: null
        });
    }
});

module.exports = router;
