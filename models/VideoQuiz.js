import mongoose from "mongoose";

// Transcript and quiz for one YouTube video, shared by all users. Both are made by the server only.
const schema = new mongoose.Schema({
  videoId: { type: String, required: true, unique: true },
  transcript: { type: String, required: true },
  mcqs: [
    {
      _id: false,
      question: String,
      options: [String],
      answer: String,
      explanation: String,
    },
  ],
  createdAt: { type: Date, default: Date.now, expires: "30d" },
});

export default mongoose.models.VideoQuiz || mongoose.model("VideoQuiz", schema);
