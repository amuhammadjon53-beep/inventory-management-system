const mongoose = require("mongoose");

// Every change to a product's quantity is recorded here (audit trail).
//   IN     = stock received (purchase, return...)
//   OUT    = stock removed (sale, damaged...)
//   ADJUST = quantity set to a counted number, or edited in the product form
const MOVEMENT_TYPES = ["IN", "OUT", "ADJUST"];

const stockMovementSchema = new mongoose.Schema({
  business: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Business"
  },
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Product",
    required: true
  },
  // Copied so the history still reads well after a product is deleted or renamed.
  productName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  type: {
    type: String,
    required: true,
    enum: MOVEMENT_TYPES
  },
  quantity: {
    type: Number,
    required: true,
    min: 0,
    validate: {
      validator: Number.isSafeInteger,
      message: "Quantity must be a whole number"
    }
  },
  quantityBefore: {
    type: Number,
    required: true
  },
  quantityAfter: {
    type: Number,
    required: true,
    min: 0
  },
  reason: {
    type: String,
    trim: true,
    maxlength: 60,
    default: ""
  },
  note: {
    type: String,
    trim: true,
    maxlength: 300,
    default: ""
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User"
  }
}, {
  timestamps: true,
  strict: "throw",
  toJSON: {
    versionKey: false,
    transform(doc, result) {
      result.id = doc._id.toString();
      delete result._id;
      return result;
    }
  }
});

stockMovementSchema.index({ product: 1, createdAt: -1 });
stockMovementSchema.index({ business: 1, createdAt: -1 });

module.exports = mongoose.model("StockMovement", stockMovementSchema);
module.exports.MOVEMENT_TYPES = MOVEMENT_TYPES;
