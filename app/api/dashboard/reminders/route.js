import { NextResponse } from "next/server";
import { readJson, requireUser, route } from "@/lib/api";
import { createReminder, getUserReminders } from "@/services/reminders/reminder.service";
import { reminderFields } from "@/services/reminders/reminderFields";

// Create a new reminder for the authenticated user
export const POST = route(async (req) => {
  const user = await requireUser(req, { name: "reminders", limit: 100 });
  const reminder = await createReminder({ ...reminderFields(await readJson(req)), userId: user._id });
  return NextResponse.json({ success: true, data: reminder }, { status: 201 });
});

// Get all reminders for the authenticated user
export const GET = route(async (req) => {
  const user = await requireUser(req);
  return NextResponse.json({ success: true, data: await getUserReminders(user._id) });
});
