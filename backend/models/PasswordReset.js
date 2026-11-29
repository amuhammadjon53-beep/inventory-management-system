const mongoose = require("mongoose");

// One-time password reset link. Only a SHA-256 hash of the token is stored,
// so someone reading the database cannot use the links.
const passwordResetSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null }
}, {
  timestamps: true,
  strict: "throw"
});

// MongoDB deletes expired reset links automatically.
passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("PasswordReset", passwordResetSchema);
