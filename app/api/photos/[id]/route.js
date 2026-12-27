import { ApiError, route } from "@/lib/api";
import { authenticate } from "@/lib/auth";
import connectDB from "@/lib/db";
import ProfilePhoto from "@/models/ProfilePhoto";
import User from "@/models/User";

// A profile photo: for its owner, and for everyone while the owner's public profile is on
export const GET = route(async (req, { params }) => {
  const { id } = await params;
  await connectDB();
  const photo = await ProfilePhoto.findOne({ publicId: String(id) });
  if (!photo || !(await maySee(req, photo.userId))) throw new ApiError(404, "Photo not found");

  return new Response(photo.data, {
    headers: { "Content-Type": photo.type, "Cache-Control": "private, max-age=86400" },
  });
});

async function maySee(req, ownerId) {
  if (await User.exists({ _id: ownerId, isActive: true, "settings.publicProfile": true })) return true;
  try {
    return (await authenticate(req))._id.equals(ownerId);
  } catch (error) {
    if (error.isAuthError) return false;
    throw error;
  }
}
