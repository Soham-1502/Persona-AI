import mongoose from "mongoose";

// One note a user wrote at a moment in a video
const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    videoId: { type: String, required: true },
    // Made by the browser, so sending the same note twice does not add it twice
    clientId: { type: String, required: true },
    seconds: { type: Number, default: 0 },
    text: { type: String, required: true },
  },
  { timestamps: true },
);
schema.index({ userId: 1, videoId: 1, clientId: 1 }, { unique: true });

export default mongoose.models.VideoNote || mongoose.model("VideoNote", schema);
