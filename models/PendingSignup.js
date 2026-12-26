import mongoose from "mongoose";

// A sign-up waiting for its email code. No account exists until the code is right.
// MongoDB deletes it an hour after it was started.
const schema = new mongoose.Schema({
  _id: String, // random, and known only to the browser that started this sign-up
  username: String,
  email: String,
  firstName: String,
  lastName: String,
  password: String, // already hashed
  codeHash: String,
  codeExpires: Date,
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, index: { expireAfterSeconds: 0 } },
});

export default mongoose.models.PendingSignup || mongoose.model("PendingSignup", schema);
