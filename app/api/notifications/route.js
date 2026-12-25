import { NextResponse } from "next/server";
import { requireUser, route } from "@/lib/api";
import { deleteAllNotifications, getUserNotifications, markAllAsRead } from "@/lib/notifications";
import { runReminderJob } from "@/services/reminders/ReminderRunner";

// Get user notifications. The page header asks every few seconds, so due reminders are delivered here.
export const GET = route(async (req) => {
  const user = await requireUser(req);
  try {
    await runReminderJob({ userId: user._id });
  } catch (error) {
    console.error("Due reminders could not be delivered:", error);
  }

  const unreadOnly = new URL(req.url).searchParams.get("unreadOnly") === "true";
  return NextResponse.json({ success: true, data: await getUserNotifications(user._id, unreadOnly) });
});

// Mark all as read
export const PATCH = route(async (req) => {
  const user = await requireUser(req);
  await markAllAsRead(user._id);
  return NextResponse.json({ success: true, message: "All notifications marked as read" });
});

// Delete all notifications
export const DELETE = route(async (req) => {
  const user = await requireUser(req);
  await deleteAllNotifications(user._id);
  return NextResponse.json({ success: true, message: "All notifications deleted" });
});
