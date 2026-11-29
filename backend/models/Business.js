const mongoose = require("mongoose");

// A business (shop / company). All products, photos and stock movements belong to one business,
// and only its members can see them.
const CURRENCIES = ["KZT", "TJS", "UZS", "KGS", "RUB", "USD", "EUR"];

const businessSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, "Business name is required"],
    trim: true,
    minlength: [2, "Business name must be at least 2 characters"],
    maxlength: [80, "Business name cannot be longer than 80 characters"]
  },
  currency: {
    type: String,
    enum: { values: CURRENCIES, message: "Currency must be one of: " + CURRENCIES.join(", ") },
    default: "KZT"
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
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

module.exports = mongoose.model("Business", businessSchema);
module.exports.CURRENCIES = CURRENCIES;
