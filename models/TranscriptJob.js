import mongoose from "mongoose";

// The work on the words of a video without captions. Creating it is the claim on the video,
// so that people who open the same video pay for it together. MongoDB deletes it after 3 hours.
const schema = new mongoose.Schema({
  _id: String, // the video ID
  status: { type: String, enum: ["working", "failed"], default: "working" },
  startedAt: { type: Date, default: Date.now, expires: "3h" },
  failedAt: Date,
  way: String, // "gemini" or "gladia": which one is at work
  reasons: { captions: String, gemini: String, gladia: String }, // why each way failed
  silent: Boolean, // failed because there is too little to hear, not because a service failed
  gladiaId: String, // once Gladia has the job
  gladiaAt: Date, // when a Gladia job was last started, which costs money
});

export default mongoose.models.TranscriptJob || mongoose.model("TranscriptJob", schema);
