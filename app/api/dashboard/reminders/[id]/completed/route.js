import { NextResponse } from "next/server";
import { idField, requireUser, route } from "@/lib/api";
import { completeReminder } from "@/services/reminders/reminder.service";

// Mark a reminder as completed
export const PATCH = route(async (req, { params }) => {
  const user = await requireUser(req);
  const reminder = await completeReminder(idField((await params).id), user._id);
  return NextResponse.json({ success: true, data: reminder, message: "Reminder marked as completed" });
});
