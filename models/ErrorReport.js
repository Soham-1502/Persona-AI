import mongoose from "mongoose";

// One row for each kind of error, for the emails to the owner. Never anything about who met it.
const schema = new mongoose.Schema(
  {
    _id: String, // made from source, place, name and message, so that the same kind is one row
    place: { type: String, required: true }, // a route or page pattern, never a real ID
    source: { type: String, enum: ["server", "browser"], required: true },
    text: String,
    count: { type: Number, default: 0 },
    firstSeen: Date,
    lastSeen: { type: Date, expires: "30d" },
    pending: Boolean, // happened since it was last emailed
    emailedAt: { type: Date, default: null },
  },
  { versionKey: false },
);
schema.index({ pending: 1, emailedAt: 1 });
schema.index({ source: 1 });

export default mongoose.models.ErrorReport || mongoose.model("ErrorReport", schema);
