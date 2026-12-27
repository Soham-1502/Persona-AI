import mongoose from "mongoose";

// How far a user got with one video. `doneAt` is set only by the server, when it grades the quiz.
const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    videoId: { type: String, required: true },
    playlistId: String,
    watchedAt: Date,
    doneAt: Date,
  },
  { timestamps: true },
);

schema.index({ userId: 1, videoId: 1 }, { unique: true });

export default mongoose.models.LessonProgress || mongoose.model("LessonProgress", schema);
