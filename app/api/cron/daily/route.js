import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError, route } from "@/lib/api";
import { runReminderJob } from "@/services/reminders/ReminderRunner";
import { sendDailySummaries } from "@/services/reminders/dailySummary";

export const maxDuration = 60;

const digest = (value) => createHash("sha256").update(value).digest();

// Called once a day by Vercel (see vercel.json), which sends CRON_SECRET as the Bearer token.
// It is safe to call more often: reminders and summaries are never sent twice.
export const GET = route(async (req) => {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization") || "";
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    throw new ApiError(401, "Unauthorized");
  }

  const { triggered } = await runReminderJob({ limit: 200 });
  const { sent } = await sendDailySummaries();
  return NextResponse.json({ success: true, reminders: triggered, summaries: sent });
});
