const mongoose = require("mongoose");

const INVITE_ROLES = ["admin", "manager", "staff"]; // nobody can be invited straight in as owner
const INVITE_DAYS = 7;

const invitationSchema = new mongoose.Schema({
  business: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Business",
    required: true
  },
  email: {
    type: String,
    required: [true, "Email is required"],
    trim: true,
    lowercase: true,
    maxlength: 254,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Please enter a valid email address"]
  },
  role: {
    type: String,
    enum: { values: INVITE_ROLES, message: "Role must be admin, manager or staff" },
    required: true
  },
  invitedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  status: {
    type: String,
    enum: ["pending", "accepted", "declined", "cancelled"],
    default: "pending"
  },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000)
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

invitationSchema.index({ email: 1, status: 1 });
invitationSchema.index({ business: 1, status: 1 });

module.exports = mongoose.model("Invitation", invitationSchema);
module.exports.INVITE_ROLES = INVITE_ROLES;
