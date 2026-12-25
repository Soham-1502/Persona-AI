import { NextResponse } from "next/server";
import { ApiError, idField, readJson, requireUser, route } from "@/lib/api";
import { deleteReminder, getReminderById, updateReminder } from "@/services/reminders/reminder.service";
import { reminderFields } from "@/services/reminders/reminderFields";

// Get a specific reminder
export const GET = route(async (req, { params }) => {
  const user = await requireUser(req);
  const reminder = await getReminderById(idField((await params).id), user._id);
  if (!reminder) throw new ApiError(404, "Reminder not found");
  return NextResponse.json({ success: true, data: reminder });
});

// Update a specific reminder
export const PATCH = route(async (req, { params }) => {
  const user = await requireUser(req);
  const id = idField((await params).id);
  const fields = reminderFields(await readJson(req), { partial: true });
  return NextResponse.json({ success: true, data: await updateReminder(id, user._id, fields) });
});

// Delete a specific reminder (soft delete)
export const DELETE = route(async (req, { params }) => {
  const user = await requireUser(req);
  const reminder = await deleteReminder(idField((await params).id), user._id);
  return NextResponse.json({ success: true, data: reminder, message: "Reminder deleted successfully" });
});
