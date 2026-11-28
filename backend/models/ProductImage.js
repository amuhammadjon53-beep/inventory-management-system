const mongoose = require("mongoose");

// Full-size product photo. Kept in its own collection so the product list
// stays small and fast (the list only carries the small thumbnail).
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

const productImageSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Product",
    required: true,
    unique: true
  },
  contentType: {
    type: String,
    required: true,
    enum: ALLOWED_TYPES
  },
  data: {
    type: Buffer,
    required: true,
    validate: {
      validator: value => value.length > 0 && value.length <= MAX_IMAGE_BYTES,
      message: "Image must be smaller than 2 MB"
    }
  },
  size: {
    type: Number,
    required: true
  },
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User"
  }
}, {
  timestamps: true,
  strict: "throw"
});

module.exports = mongoose.model("ProductImage", productImageSchema);
module.exports.ALLOWED_TYPES = ALLOWED_TYPES;
module.exports.MAX_IMAGE_BYTES = MAX_IMAGE_BYTES;
