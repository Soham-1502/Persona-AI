import { NextResponse } from "next/server";
import { requireUser, route } from "@/lib/api";
import { getReminderStats } from "@/services/reminders/reminder.service";

// Get reminder statistics for the authenticated user
export const GET = route(async (req) => {
  const user = await requireUser(req);
  return NextResponse.json({ success: true, data: await getReminderStats(user._id) });
});
