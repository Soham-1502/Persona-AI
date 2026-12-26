import mongoose from "mongoose";

// An uploaded profile photo, kept out of the user record because that is read with every request
const profilePhotoSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    publicId: { type: String, required: true, unique: true }, // random, part of the photo's address
    data: { type: Buffer, required: true },
    type: { type: String, required: true },
  },
  { timestamps: true },
);

export default mongoose.models.ProfilePhoto || mongoose.model("ProfilePhoto", profilePhotoSchema);
