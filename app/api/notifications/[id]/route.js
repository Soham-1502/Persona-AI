import { NextResponse } from "next/server";
import { ApiError, idField, requireUser, route } from "@/lib/api";
import { deleteNotification, markNotificationAsRead } from "@/lib/notifications";

// Mark single notification as read
export const PATCH = route(async (req, { params }) => {
  const user = await requireUser(req);
  const notification = await markNotificationAsRead(idField((await params).id), user._id);
  if (!notification) throw new ApiError(404, "Notification not found");
  return NextResponse.json({ success: true, data: notification });
});

// Delete single notification
export const DELETE = route(async (req, { params }) => {
  const user = await requireUser(req);
  const notification = await deleteNotification(idField((await params).id), user._id);
  if (!notification) throw new ApiError(404, "Notification not found");
  return NextResponse.json({ success: true, message: "Notification deleted" });
});
