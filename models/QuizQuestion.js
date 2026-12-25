import mongoose from "mongoose";

// Keeps the answer on the server until the user has answered the question.
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  question: { type: String, required: true },
  answer: { type: String, required: true },
  difficulty: { type: String, enum: ["easy", "medium", "hard"], default: "medium" },
  topicPath: { type: String, default: null },
  answeredAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now, expires: "7d" },
});

export default mongoose.models.QuizQuestion || mongoose.model("QuizQuestion", schema);
