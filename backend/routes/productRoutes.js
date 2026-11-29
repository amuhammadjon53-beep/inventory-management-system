const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const ProductImage = require("../models/ProductImage");
const StockMovement = require("../models/StockMovement");
const authMiddleware = require("../middleware/authMiddleware");
const { requireBusiness, requireRole } = require("../middleware/businessMiddleware");

const router = express.Router();
// Every route: must be logged in AND a member of the business in the X-Business-Id header.
// req.businessId is then used in every query, so one business can never see another's data.
router.use(authMiddleware, requireBusiness);

// Fields the client is allowed to send when creating / editing a product.
const EDITABLE_FIELDS = ["name", "category", "price", "quantity", "lowStock", "sku", "description", "location"];

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function send(res, status, message, data = null) {
    res.status(status).json({ success: status < 400, message, data });
}

function handleError(res, error, fallbackMessage) {
    if (error.status) {
        return send(res, error.status, error.message);
    }
    if (error.name === "ValidationError" || error.name === "StrictModeError" || error.name === "CastError") {
        return send(res, 400, error.message);
    }
    console.error(fallbackMessage, error);
    return send(res, 500, fallbackMessage);
}

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function currentUserId(req) {
    const id = req.user && req.user.sub;
    return mongoose.Types.ObjectId.isValid(id) ? id : undefined;
}

// Reject unknown fields (same idea as the schema's strict: "throw").
function pickEditable(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw httpError(400, "Request body must be a JSON object");
    }
    const unknown = Object.keys(body).filter(key => !EDITABLE_FIELDS.includes(key));
    if (unknown.length > 0) {
        throw httpError(400, `Unknown field(s): ${unknown.join(", ")}`);
    }
    return { ...body };
}

// Find a product of this business that is not deleted, or throw 404.
async function findActiveProduct(id, businessId) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
        throw httpError(400, "Invalid product id");
    }
    const product = await Product.findOne({ _id: id, business: businessId, deletedAt: null });
    if (!product) {
        throw httpError(404, "Product not found");
    }
    return product;
}

function recordMovement(product, fields, req) {
    return StockMovement.create({
        business: req.businessId,
        product: product._id,
        productName: product.name,
        user: currentUserId(req),
        ...fields
    });
}

// "data:image/jpeg;base64,...." -> { contentType, buffer }
function parseDataUrl(dataUrl, maxBytes, label) {
    if (typeof dataUrl !== "string") {
        throw httpError(400, `${label} must be a data URL string`);
    }
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
        throw httpError(400, `${label} must be a JPEG, PNG or WebP image`);
    }
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.length === 0 || buffer.length > maxBytes) {
        throw httpError(400, `${label} is too large (max ${Math.round(maxBytes / 1024)} KB)`);
    }
    // Check the file really is the image type it claims to be.
    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8;
    const isPng = buffer.subarray(0, 4).toString("hex") === "89504e47";
    const isWebp = buffer.subarray(0, 4).toString() === "RIFF" && buffer.subarray(8, 12).toString() === "WEBP";
    const ok = { "image/jpeg": isJpeg, "image/png": isPng, "image/webp": isWebp }[match[1]];
    if (!ok) {
        throw httpError(400, `${label} is not a valid image file`);
    }
    return { contentType: match[1], buffer };
}

/* ------------------------------------------------------------------ */
/* Products                                                            */
/* ------------------------------------------------------------------ */

// GET all products (deleted ones are hidden)
router.get("/", async (req, res) => {
    try {
        const products = await Product.find({ business: req.businessId, deletedAt: null }).sort({ createdAt: 1 });
        send(res, 200, "Products retrieved successfully", products);
    } catch (error) {
        handleError(res, error, "Failed to retrieve products");
    }
});

// GET one product
router.get("/:id", async (req, res) => {
    try {
        const product = await findActiveProduct(req.params.id, req.businessId);
        send(res, 200, "Product retrieved successfully", product);
    } catch (error) {
        handleError(res, error, "Failed to retrieve product");
    }
});

// POST a new product (manager or higher)
router.post("/", requireRole("manager"), async (req, res) => {
    try {
        const fields = pickEditable(req.body);
        const userId = currentUserId(req);
        const newProduct = new Product({ ...fields, business: req.businessId, createdBy: userId, updatedBy: userId });
        const savedProduct = await newProduct.save();

        if (savedProduct.quantity > 0) {
            await recordMovement(savedProduct, {
                type: "IN",
                quantity: savedProduct.quantity,
                quantityBefore: 0,
                quantityAfter: savedProduct.quantity,
                reason: "Initial stock"
            }, req);
        }

        send(res, 201, "Product created successfully", savedProduct);
    } catch (error) {
        handleError(res, error, "Failed to create product");
    }
});

// PUT update an existing product (manager or higher)
router.put("/:id", requireRole("manager"), async (req, res) => {
    try {
        const fields = pickEditable(req.body);
        const product = await findActiveProduct(req.params.id, req.businessId);
        const quantityBefore = product.quantity;

        product.set(fields);
        product.updatedBy = currentUserId(req);
        const updatedProduct = await product.save();

        // Editing the quantity directly is logged as an adjustment.
        if (updatedProduct.quantity !== quantityBefore) {
            await recordMovement(updatedProduct, {
                type: "ADJUST",
                quantity: updatedProduct.quantity,
                quantityBefore,
                quantityAfter: updatedProduct.quantity,
                reason: "Edited in product form"
            }, req);
        }

        send(res, 200, "Product updated successfully", updatedProduct);
    } catch (error) {
        handleError(res, error, "Failed to update product");
    }
});

// DELETE a product (soft delete so it can be restored with "Undo") (manager or higher)
router.delete("/:id", requireRole("manager"), async (req, res) => {
    try {
        const product = await findActiveProduct(req.params.id, req.businessId);
        product.deletedAt = new Date();
        product.updatedBy = currentUserId(req);
        await product.save();
        send(res, 200, "Product deleted successfully", { id: product.id });
    } catch (error) {
        handleError(res, error, "Failed to delete product");
    }
});

// POST restore a deleted product (manager or higher)
router.post("/:id/restore", requireRole("manager"), async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            throw httpError(400, "Invalid product id");
        }
        const product = await Product.findOne({ _id: req.params.id, business: req.businessId, deletedAt: { $ne: null } });
        if (!product) {
            throw httpError(404, "Deleted product not found");
        }
        product.deletedAt = null;
        product.updatedBy = currentUserId(req);
        await product.save();
        send(res, 200, "Product restored successfully", product);
    } catch (error) {
        handleError(res, error, "Failed to restore product");
    }
});

/* ------------------------------------------------------------------ */
/* Photos                                                              */
/* ------------------------------------------------------------------ */

// GET the full-size photo as a data URL
router.get("/:id/image", async (req, res) => {
    try {
        const product = await findActiveProduct(req.params.id, req.businessId);
        const image = await ProductImage.findOne({ product: product._id });
        if (!image) {
            throw httpError(404, "This product has no photo");
        }
        send(res, 200, "Image retrieved successfully", {
            image: `data:${image.contentType};base64,${image.data.toString("base64")}`,
            size: image.size,
            updatedAt: image.updatedAt
        });
    } catch (error) {
        handleError(res, error, "Failed to retrieve image");
    }
});

// PUT upload / replace the photo (manager or higher).  Body: { image: "data:image/jpeg;base64,...", thumbnail: "data:..." }
router.put("/:id/image", requireRole("manager"), async (req, res) => {
    try {
        const product = await findActiveProduct(req.params.id, req.businessId);
        const { image, thumbnail } = req.body || {};

        const full = parseDataUrl(image, ProductImage.MAX_IMAGE_BYTES, "Image");
        parseDataUrl(thumbnail, 50 * 1024, "Thumbnail");

        // Load the existing photo (or start a new one) and save it as a document,
        // so the size check sees a normal Buffer.
        let photo = await ProductImage.findOne({ product: product._id });
        if (!photo) {
            photo = new ProductImage({ product: product._id });
        }
        photo.contentType = full.contentType;
        photo.data = full.buffer;
        photo.size = full.buffer.length;
        photo.uploadedBy = currentUserId(req);
        await photo.save();

        product.thumbnail = thumbnail;
        product.hasImage = true;
        product.updatedBy = currentUserId(req);
        await product.save();

        send(res, 200, "Image uploaded successfully", product);
    } catch (error) {
        handleError(res, error, "Failed to upload image");
    }
});

// DELETE the photo (manager or higher)
router.delete("/:id/image", requireRole("manager"), async (req, res) => {
    try {
        const product = await findActiveProduct(req.params.id, req.businessId);
        await ProductImage.deleteOne({ product: product._id });
        product.thumbnail = undefined;
        product.hasImage = false;
        product.updatedBy = currentUserId(req);
        await product.save();
        send(res, 200, "Image removed successfully", product);
    } catch (error) {
        handleError(res, error, "Failed to remove image");
    }
});

/* ------------------------------------------------------------------ */
/* Stock in / out                                                      */
/* ------------------------------------------------------------------ */

// POST record a stock movement.  Body: { type: "IN"|"OUT"|"ADJUST", quantity, reason, note }
router.post("/:id/stock", async (req, res) => {
    try {
        const { type, reason = "", note = "" } = req.body || {};
        const quantity = req.body ? req.body.quantity : undefined;

        if (!StockMovement.MOVEMENT_TYPES.includes(type)) {
            throw httpError(400, "Type must be IN, OUT or ADJUST");
        }
        if (!Number.isSafeInteger(quantity) || quantity < 0) {
            throw httpError(400, "Quantity must be a whole number of 0 or more");
        }
        if (type === "ADJUST" && req.role === "staff") {
            throw httpError(403, "Staff can record stock in and out. Ask a manager to adjust stock.");
        }
        if (type !== "ADJUST" && quantity === 0) {
            throw httpError(400, "Quantity must be more than 0");
        }
        if (typeof reason !== "string" || typeof note !== "string") {
            throw httpError(400, "Reason and note must be text");
        }

        const product = await findActiveProduct(req.params.id, req.businessId);
        const userId = currentUserId(req);
        let updated;

        // Atomic updates, so two people changing stock at the same time can't break the numbers.
        if (type === "IN") {
            updated = await Product.findOneAndUpdate(
                { _id: product._id, business: req.businessId, deletedAt: null },
                { $inc: { quantity }, $set: { updatedBy: userId } },
                { returnDocument: "after" }
            );
        } else if (type === "OUT") {
            updated = await Product.findOneAndUpdate(
                { _id: product._id, business: req.businessId, deletedAt: null, quantity: { $gte: quantity } },
                { $inc: { quantity: -quantity }, $set: { updatedBy: userId } },
                { returnDocument: "after" }
            );
            if (!updated) {
                throw httpError(400, `Not enough stock. Only ${product.quantity} available.`);
            }
        } else {
            updated = await Product.findOneAndUpdate(
                { _id: product._id, business: req.businessId, deletedAt: null },
                { $set: { quantity, updatedBy: userId } },
                { returnDocument: "after" }
            );
        }

        if (!updated) {
            throw httpError(404, "Product not found");
        }

        const quantityBefore = type === "IN" ? updated.quantity - quantity
            : type === "OUT" ? updated.quantity + quantity
                : product.quantity;

        const movement = await recordMovement(updated, {
            type,
            quantity,
            quantityBefore,
            quantityAfter: updated.quantity,
            reason: reason || { IN: "Received", OUT: "Sold", ADJUST: "Stock count" }[type],
            note
        }, req);

        send(res, 201, "Stock updated successfully", { product: updated, movement });
    } catch (error) {
        handleError(res, error, "Failed to update stock");
    }
});

// GET movement history for one product
router.get("/:id/movements", async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            throw httpError(400, "Invalid product id");
        }
        const movements = await StockMovement.find({ product: req.params.id, business: req.businessId })
            .populate("user", "name")
            .sort({ createdAt: -1 })
            .limit(100);
        send(res, 200, "Movements retrieved successfully", movements);
    } catch (error) {
        handleError(res, error, "Failed to retrieve movements");
    }
});

module.exports = router;
