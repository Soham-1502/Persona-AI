import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireCronSecret } from "@/lib/cron";
import { runReminderJob } from "@/services/reminders/ReminderRunner";

export const maxDuration = 60;

// Called every 15 minutes by Vercel (see vercel.json), so that reminders arrive when no page is open.
export const GET = route(async (req) => {
  requireCronSecret(req);
  // Stops well before maxDuration, so that an email in progress can finish
  const { triggered } = await runReminderJob({ limit: 200, deadline: Date.now() + 25_000 });
  return NextResponse.json({ success: true, reminders: triggered });
});
