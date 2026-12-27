import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireCronSecret } from "@/lib/cron";
import connectDB from "@/lib/db";
import { eraseDeleted } from "@/lib/erase-deleted";
import { checkJob, jobFinished } from "@/lib/error-emails";
import { moveOldPhotos } from "@/lib/profile-photos";
import { runReminderJob } from "@/services/reminders/ReminderRunner";
import { sendDailySummaries } from "@/services/reminders/dailySummary";
import { reportError } from "@/lib/report-error";

export const maxDuration = 60;

// Called once a day by Vercel (see vercel.json). Reminders have their own schedule; they are delivered
// here too, as a backup. It is safe to call more often: reminders and summaries are never sent twice.
export const GET = route(async (req) => {
  requireCronSecret(req);

  // Items deleted before deleting meant erasing. A problem here must not stop the reminders or emails.
  try {
    await connectDB();
    await eraseDeleted();
  } catch (error) {
    await reportError("daily job: erasing deleted items", error);
  }

  try {
    await connectDB();
    await checkJob("reminders");
  } catch (error) {
    await reportError("daily job: checking the reminder job", error);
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
    await reportError("daily job: moving old photos", error);
  }
  await jobFinished("daily");
  return NextResponse.json({ success: true, reminders: triggered, summaries: sent });
});
