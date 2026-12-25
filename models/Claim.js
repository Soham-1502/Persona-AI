import mongoose from "mongoose";

// One document per thing that may happen only once, such as the XP for a user's video quiz
const schema = new mongoose.Schema({
  _id: String,
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.models.Claim || mongoose.model("Claim", schema);
