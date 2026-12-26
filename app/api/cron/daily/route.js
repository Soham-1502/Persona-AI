import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError, route } from "@/lib/api";
import connectDB from "@/lib/db";
import { eraseDeleted } from "@/lib/erase-deleted";
import { moveOldPhotos } from "@/lib/profile-photos";
import { runReminderJob } from "@/services/reminders/ReminderRunner";
import { sendDailySummaries } from "@/services/reminders/dailySummary";
import { safeError } from "@/lib/safe-error";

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

  // Items deleted before deleting meant erasing. A problem here must not stop the reminders or emails.
  try {
    await connectDB();
    await eraseDeleted();
  } catch (error) {
    console.error("Deleted items could not be erased:", safeError(error));
  }

  // Both steps must fit in maxDuration, with time left for the email in progress.
  // Whatever is left over is picked up by the next run.
  const start = Date.now();
  const { triggered } = await runReminderJob({ limit: 200, deadline: start + 20_000 });
  const { sent } = await sendDailySummaries({ deadline: start + 40_000 });
  // Photos still in the user records move out, a few each day. Last, and a problem only gets logged.
  try {
    await moveOldPhotos({ deadline: start + 50_000 });
  } catch (error) {
    console.error("Old photos could not be moved:", safeError(error));
  }
  return NextResponse.json({ success: true, reminders: triggered, summaries: sent });
});
