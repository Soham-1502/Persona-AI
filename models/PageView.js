import mongoose from "mongoose";

// Anonymous daily totals. Nothing here says who viewed the page.
const schema = new mongoose.Schema({
  day: { type: String, required: true },
  page: { type: String, required: true },
  count: { type: Number, default: 0 },
});
schema.index({ day: 1, page: 1 }, { unique: true });

export default mongoose.models.PageView || mongoose.model("PageView", schema);
