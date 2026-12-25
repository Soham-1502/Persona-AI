import { NextResponse } from "next/server";
import { ApiError, readJson, requireUser, route } from "@/lib/api";
import { authenticateAndRead } from "@/lib/auth";
import User from "@/models/User";

const SETTINGS = ["reminderEmails", "accountEmails", "push", "publicProfile", "analytics"];

const view = (user) => ({
  success: true,
  username: user.username,
  settings: Object.fromEntries(SETTINGS.map((key) => [key, Boolean(user.settings[key])])),
});

export const GET = route(async (req) => {
  // With the password, which the login check leaves out
  const [, user] = await authenticateAndRead(req, async (userId) => User.findById(userId));
  return NextResponse.json({ ...view(user), hasPassword: user.hasPassword() });
});

export const PATCH = route(async (req) => {
  const user = await requireUser(req, { name: "settings", limit: 200 });
  const body = await readJson(req);
  const changes = Object.entries(body);
  if (!changes.length || !changes.every(([key, value]) => SETTINGS.includes(key) && typeof value === "boolean")) {
    throw new ApiError(400, "Invalid settings");
  }

  const updated = await User.findByIdAndUpdate(
    user._id,
    { $set: Object.fromEntries(changes.map(([key, value]) => [`settings.${key}`, value])) },
    { returnDocument: "after" },
  );
  return NextResponse.json(view(updated));
});
