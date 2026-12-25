import { NextResponse } from "next/server";
import { ApiError, readJson, requireUser, route, text } from "@/lib/api";
import { isPushEndpoint, pushConfigured } from "@/lib/push";
import User from "@/models/User";

const MAX_BROWSERS = 5;

// Turn on push notifications for this browser
export const POST = route(async (req) => {
  const user = await requireUser(req, { name: "push", limit: 30 });
  if (!pushConfigured()) throw new ApiError(503, "Push notifications are not set up on this server.");

  const { subscription } = await readJson(req);
  const endpoint = text(subscription?.endpoint, "endpoint", { max: 1000 });
  if (!isPushEndpoint(endpoint)) throw new ApiError(400, "Invalid subscription");
  const keys = {
    p256dh: text(subscription.keys?.p256dh, "p256dh", { max: 200 }),
    auth: text(subscription.keys?.auth, "auth", { max: 100 }),
  };

  // A browser belongs to whoever turned push on last, so a shared computer doesn't leak reminders
  await User.updateMany({ "pushSubscriptions.endpoint": endpoint }, { $pull: { pushSubscriptions: { endpoint } } });
  await User.updateOne(
    { _id: user._id },
    {
      $set: { "settings.push": true },
      $push: { pushSubscriptions: { $each: [{ endpoint, keys }], $slice: -MAX_BROWSERS } },
    },
  );
  return NextResponse.json({ success: true });
});

// Turn off push notifications for this browser. Other browsers stay on.
export const DELETE = route(async (req) => {
  const user = await requireUser(req);
  const endpoint = text((await readJson(req)).endpoint, "endpoint", { max: 1000, required: false });
  const updated = await User.findByIdAndUpdate(
    user._id,
    { $pull: { pushSubscriptions: { endpoint } } },
    { returnDocument: "after" },
  );
  if (!updated.pushSubscriptions.length) {
    await User.updateOne({ _id: user._id, "pushSubscriptions.0": { $exists: false } }, { $set: { "settings.push": false } });
  }
  return NextResponse.json({ success: true });
});
