const mongoose = require("mongoose");

// Links a user to a business with a role.
//   owner   - everything, including deleting the business and handing over ownership
//   admin   - manage team members and invitations, edit business settings
//   manager - add / edit / delete products and photos, adjust stock
//   staff   - view everything, record stock in and out
const ROLES = ["owner", "admin", "manager", "staff"];
const ROLE_RANK = { owner: 4, admin: 3, manager: 2, staff: 1 };

const membershipSchema = new mongoose.Schema({
  business: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Business",
    required: true
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  role: {
    type: String,
    enum: ROLES,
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

// A person can be in a business only once.
membershipSchema.index({ business: 1, user: 1 }, { unique: true });
membershipSchema.index({ user: 1 });

module.exports = mongoose.model("Membership", membershipSchema);
module.exports.ROLES = ROLES;
module.exports.ROLE_RANK = ROLE_RANK;
