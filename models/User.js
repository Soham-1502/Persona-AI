// models/User.js
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
  },
  password: {
    type: String,
    required: function () {
      return !this.fromGoogle; // Password not required for Google users
    },
  },
  firstName: {
    type: String,
    required: true,
    trim: true,
  },
  lastName: {
    type: String,
    default: "", // Google accounts can have a one-word name
    trim: true,
  },

  seenQuestions: {
    type: [String],
    default: [],
  },
  // Google OAuth fields
  googleId: {
    type: String,
  },
  fromGoogle: {
    type: Boolean,
    default: false,
  },
  picture: {
    type: String,
    default: "",
  },

  // Game statistics
  gameStats: {
    totalScore: {
      type: Number,
      default: 0,
    },
    gamesPlayed: {
      type: Number,
      default: 0,
    },
    correctAnswers: {
      type: Number,
      default: 0,
    },
    totalQuestions: {
      type: Number,
      default: 0,
    },
    highestScore: {
      type: Number,
      default: 0,
    },
    averageScore: {
      type: Number,
      default: 0,
    },
    lastGameDate: {
      type: Date,
      default: null,
    },
  },

  // Micro-Learning stats
  microLearningStats: {
    lessonsCompleted: { type: Number, default: 0 },
    totalXP: { type: Number, default: 0 },
    lastLessonDate: { type: Date, default: null },
    currentStreak: { type: Number, default: 0 },
    longestStreak: { type: Number, default: 0 },
  },

  // Social Mentor stats
  mentorStats: {
    sessionsAttended: { type: Number, default: 0 },
    scenariosCompleted: { type: Number, default: 0 },
    lastSessionDate: { type: Date, default: null },
    averageConfidenceScore: { type: Number, default: 0 },
  },

  // Confidence Coach stats
  confidenceCoachStats: {
    sessionsCompleted: { type: Number, default: 0 },
    voiceTrainingMinutes: { type: Number, default: 0 },
    lastSessionDate: { type: Date, default: null },
    averageScore: { type: Number, default: 0 },
  },

  // Profile information
  profile: {
    firstName: String,
    lastName: String,
    avatar: String,
    bio: String,
  },

  // Choices from onboarding. Empty until the user picks; onboardedAt is also set when they skip.
  preferences: {
    goal: String,
    area: String,
    pace: String,
    style: String,
    mentor: String,
    timeZone: String,
    onboardedAt: Date,
  },

  // Choices made in the Settings window. Anything that sends mail or makes data public is opt-in.
  settings: {
    reminderEmails: { type: Boolean, default: false },
    accountEmails: { type: Boolean, default: true },
    push: { type: Boolean, default: false },
    publicProfile: { type: Boolean, default: false },
    analytics: { type: Boolean, default: false },
  },
  // One entry per browser that turned on push notifications
  pushSubscriptions: [
    { _id: false, endpoint: String, keys: { p256dh: String, auth: String } },
  ],
  lastSummaryDay: { type: String }, // YYYY-MM-DD of the last daily summary email

  // Account status
  isVerified: {
    type: Boolean,
    default: false,
  },
  isActive: {
    type: Boolean,
    default: true,
  },

  // Login tracking
  lastLogin: {
    type: Date,
    default: Date.now,
  },
  loginCount: {
    type: Number,
    default: 0,
  },

  // Raised to log out every device. A token made before the raise is refused.
  tokenVersion: { type: Number, default: 0 },

  // Password reset
  resetPasswordToken: { type: String },
  resetPasswordExpires: { type: Date },
  resetOTP: { type: String },
  resetOTPExpiry: { type: Date },
  resetOTPAttempts: { type: Number, default: 0 },

  // Timestamps
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

// ✅ Virtual for full name
userSchema.virtual("fullName").get(function () {
  return `${this.firstName} ${this.lastName}`.trim();
});

// ✅ Virtual for accuracy calculation
userSchema.virtual("accuracy").get(function () {
  if (this.gameStats.totalQuestions === 0) return 0;
  return Math.round(
    (this.gameStats.correctAnswers / this.gameStats.totalQuestions) * 100,
  );
});

// ✅ Pre-save middleware for password hashing
userSchema.pre("save", async function () {
  // Update timestamp
  this.updatedAt = new Date();

  // Always hash a new password, including on accounts linked to Google
  if (!this.isModified("password") || !this.password) return;
  // Sign-up hashes the password before the account exists. $locals can only be set by server code.
  if (this.$locals.passwordIsHashed && this.hasPassword()) return;

  try {
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
  } catch (error) {
    throw error;
  }
});

// A usable password is a bcrypt hash. Google-only accounts have none, though old
// ones may still hold a plain-text placeholder.
userSchema.methods.hasPassword = function () {
  return /^\$2[aby]\$/.test(this.password || "");
};

// ✅ Method to compare passwords
userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password) return false; // Google-only accounts have no password
  return await bcrypt.compare(candidatePassword, this.password);
};

// ✅ Method to get user's rank
userSchema.methods.getUserRank = async function () {
  const User = this.constructor;
  const usersWithHigherScores = await User.countDocuments({
    "gameStats.totalScore": { $gt: this.gameStats.totalScore },
  });
  return usersWithHigherScores + 1;
};

// ✅ Static method to get leaderboard
userSchema.statics.getLeaderboard = async function (limit = 10) {
  return this.find({ "gameStats.gamesPlayed": { $gt: 0 } })
    .select("username firstName lastName gameStats profile.avatar")
    .sort({ "gameStats.totalScore": -1 })
    .limit(limit);
};

// Logs out every device, and stops push messages to them. Call save() afterwards.
userSchema.methods.logOutEverywhere = function () {
  this.tokenVersion = (this.tokenVersion || 0) + 1;
  this.pushSubscriptions = [];
  this.settings.push = false;
};

// ✅ Generate auth token
userSchema.methods.generateAuthToken = function (expiresIn = "7d") {
  const token = jwt.sign(
    { userId: this._id, email: this.email, v: this.tokenVersion || 0 },
    process.env.JWT_SECRET,
    { expiresIn },
  );
  return token;
};

// ✅ Ensure virtual fields are included in JSON
userSchema.set("toJSON", { virtuals: true });
userSchema.set("toObject", { virtuals: true });

// ✅ Create indexes for performance
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ username: 1 }, { unique: true });
userSchema.index({ googleId: 1 }, { sparse: true });
userSchema.index({ "gameStats.totalScore": -1 });
userSchema.index({ "gameStats.gamesPlayed": -1 });

// ✅ IMPORTANT: This makes User model use the same database as Reminder
// Since db.js connects to "User" database by default, this will work automatically
const User = mongoose.models.User || mongoose.model("User", userSchema);

export { User };
export default User;
