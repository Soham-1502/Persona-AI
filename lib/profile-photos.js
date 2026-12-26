import { randomUUID } from "node:crypto";
import ProfilePhoto from "@/models/ProfilePhoto";
import User from "@/models/User";
import { safeError } from "@/lib/safe-error";

// The browser sends a 256 x 256 JPEG, which is far smaller than this
export const MAX_UPLOAD = 300 * 1024;

const startsWith = (data, bytes, at = 0) => data.subarray(at, at + bytes.length).equals(Buffer.from(bytes, "latin1"));

/** The type of an image, read from its first bytes, or null if it isn't a JPEG, PNG or WebP. */
function imageType(data) {
  if (startsWith(data, "\xff\xd8\xff")) return "image/jpeg";
  if (startsWith(data, "\x89PNG\r\n\x1a\n")) return "image/png";
  if (startsWith(data, "RIFF") && startsWith(data, "WEBP", 8)) return "image/webp";
  return null;
}

/** `{ data, type }` of a `data:` address that holds an image, or null. */
export function readDataUrl(url) {
  const base64 = url.match(/^data:image\/[\w+.-]+;base64,([A-Za-z0-9+/=\s]+)$/)?.[1];
  const data = base64 && Buffer.from(base64, "base64");
  const type = data && imageType(data);
  return type ? { data, type } : null;
}

export const newPublicId = () => randomUUID();
export const photoAddress = (publicId) => `/api/photos/${publicId}`;

/** Stores the user's photo in place of the one before. */
export function savePhoto(userId, publicId, { data, type }) {
  return ProfilePhoto.findOneAndUpdate({ userId }, { publicId, data, type }, { upsert: true });
}

export const deletePhoto = (userId) => ProfilePhoto.deleteOne({ userId });

/**
 * Moves pictures that are still stored in the user record into ProfilePhoto, one user at a time.
 * A new upload is never overwritten: a photo is only added where there is none, and the user
 * changes only if the picture is still the same. A picture that can't be read stays as it is.
 */
export async function moveOldPhotos({ limit = 50, deadline = Infinity } = {}) {
  // Nothing shows this second copy
  await User.updateMany(
    { "profile.avatar": /^data:/, picture: { $not: /^data:/ } },
    { $unset: { "profile.avatar": 1 } },
  );

  let moved = 0;
  for (const { _id } of await User.find({ picture: /^data:/ }).select("_id").lean()) {
    if (moved >= limit || Date.now() >= deadline) break;
    try {
      // Read before the user: an upload changes the picture first, so while the picture is still
      // a data: address, a photo found here was left behind by a run that stopped halfway
      const left = await ProfilePhoto.findOne({ userId: _id }).select("publicId").lean();
      const user = await User.findById(_id).select("picture").lean();
      const image = user?.picture?.startsWith("data:") && readDataUrl(user.picture);
      if (!image) continue;
      if (left) await ProfilePhoto.deleteOne({ userId: _id, publicId: left.publicId });

      const publicId = newPublicId();
      await ProfilePhoto.create({ userId: _id, publicId, ...image });
      const { modifiedCount } = await User.updateOne(
        { _id, picture: user.picture },
        { $set: { picture: photoAddress(publicId) }, $unset: { "profile.avatar": 1 } },
      );
      if (modifiedCount) moved++;
      else await ProfilePhoto.deleteOne({ userId: _id, publicId });
    } catch (error) {
      console.error(`A profile photo could not be moved:`, safeError(error));
    }
  }
  return moved;
}
