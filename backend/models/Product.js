const mongoose = require("mongoose");

const categories = [
  "General", "Food and Drink", "Clothing", "Electronics", "Supplies", "Other"
];

function parsePrice(value) {
  if (value == null) return value;
  const text = String(value);
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new Error("Price must be non-negative with at most two decimal places");
  }
  return mongoose.Types.Decimal128.fromString(text);
}

const productSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  category: {
    type: String,
    required: true,
    trim: true,
    enum: categories
  },
  price: {
    type: mongoose.Schema.Types.Decimal128,
    required: true,
    set: parsePrice,
    get: value => value == null ? value : value.toString()
  },
  quantity: {
    type: Number,
    required: true,
    min: 0,
    max: 2147483647,
    validate: {
      validator: Number.isInteger,
      message: "Quantity must be a whole number"
    }
  },
  lowStock: {
    type: Number,
    min: 0,
    validate: {
      validator: Number.isSafeInteger,
      message: "Low stock threshold must be a whole number"
    }
  },
  // The business this product belongs to. Every query filters by it.
  // (Not "required" so products created before businesses existed still load;
  //  run scripts/migrate-to-businesses.js once to give them a business.)
  business: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Business"
  },
  // Optional product code, e.g. "EL-001" or a barcode number.
  sku: {
    type: String,
    trim: true,
    uppercase: true,
    maxlength: 40
  },
  description: {
    type: String,
    trim: true,
    maxlength: 500
  },
  // Where the product is kept, e.g. "Shelf A3" or "Warehouse 2".
  location: {
    type: String,
    trim: true,
    maxlength: 60
  },
  // Small preview image (data URL, max ~50 KB) shown in the inventory table.
  // The full-size photo is stored separately in the ProductImage collection.
  thumbnail: {
    type: String,
    maxlength: 70000
  },
  hasImage: {
    type: Boolean,
    default: false
  },
  // Who created / last changed the product.
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User"
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User"
  },
  // Soft delete: set when a product is deleted so it can be restored ("Undo").
  deletedAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true,
  strict: "throw",
  toJSON: {
    getters: true,
    versionKey: false,
    transform(doc, result) {
      if (doc._id) {
        result.id = doc._id.toString();
      }
      delete result._id;
      return result;
    }
  }
});

productSchema.index({ business: 1, deletedAt: 1 });

module.exports = mongoose.model("Product", productSchema);
module.exports.categories = categories;
