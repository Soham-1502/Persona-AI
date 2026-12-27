import { NextResponse } from "next/server";
import { ApiError, readJson, requireUser, route } from "@/lib/api";
import { isTimeZone } from "@/lib/activity";
import { CHOICES } from "@/lib/personalize";
import User from "@/models/User";

const view = (user) => ({
  success: true,
  preferences: Object.fromEntries(
    [...Object.keys(CHOICES), "timeZone"].map((key) => [key, user.preferences?.[key] || null]),
  ),
  onboarded: Boolean(user.preferences?.onboardedAt),
});

export const GET = route(async (req) => NextResponse.json(view(await requireUser(req))));

/** Saves any of the onboarding choices. `onboarded: true` ends the onboarding, also when it was skipped. */
export const PATCH = route(async (req) => {
  const user = await requireUser(req, { name: "preferences", limit: 100 });
  const { onboarded, ...choices } = await readJson(req);

  const valid = Object.entries(choices).every(([key, value]) =>
    key === "timeZone" ? isTimeZone(value) : Object.hasOwn(CHOICES, key) && Object.hasOwn(CHOICES[key], value),
  );
  if (!valid || (onboarded !== undefined && onboarded !== true)) throw new ApiError(400, "Invalid preferences");

  const changes = Object.fromEntries(Object.entries(choices).map(([key, value]) => [`preferences.${key}`, value]));
  if (onboarded) changes["preferences.onboardedAt"] = new Date();
  if (!Object.keys(changes).length) throw new ApiError(400, "Invalid preferences");

  const updated = await User.findByIdAndUpdate(user._id, { $set: changes }, { returnDocument: "after" });
  return NextResponse.json(view(updated));
});
