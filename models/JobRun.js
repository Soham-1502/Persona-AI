import mongoose from "mongoose";

// When each scheduled job last finished, so that one can tell the owner when the other stops
const schema = new mongoose.Schema(
  { _id: String, finishedAt: Date, alertedAt: { type: Date, default: null } },
  { versionKey: false },
);

export default mongoose.models.JobRun || mongoose.model("JobRun", schema);
