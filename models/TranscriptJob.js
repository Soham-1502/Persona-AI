import mongoose from "mongoose";

// One speech-to-text job for a video that has no captions. Creating it is the claim on the video,
// so that people who open the same video pay for one job together. MongoDB deletes it after 3 hours.
const schema = new mongoose.Schema({
  _id: String, // the video ID
  gladiaId: String, // missing while the job is being started
  status: { type: String, enum: ["working", "failed"], default: "working" },
  startedAt: { type: Date, default: Date.now, expires: "3h" },
  failedAt: Date,
});

export default mongoose.models.TranscriptJob || mongoose.model("TranscriptJob", schema);
