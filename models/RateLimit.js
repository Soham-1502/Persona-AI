import mongoose from "mongoose";

// One counter per key and time window. MongoDB deletes it after the window ends.
const schema = new mongoose.Schema({
  _id: String,
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, index: { expireAfterSeconds: 0 } },
});

export default mongoose.models.RateLimit || mongoose.model("RateLimit", schema);
