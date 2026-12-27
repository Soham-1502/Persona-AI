import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireCronSecret } from "@/lib/cron";
import connectDB from "@/lib/db";
import { checkJob, emailOwner, jobFinished, sendErrorReports } from "@/lib/error-emails";
import { mailConfigured } from "@/lib/mailer";
import { reportError } from "@/lib/report-error";
import { safeError } from "@/lib/safe-error";
import { runReminderJob } from "@/services/reminders/ReminderRunner";

export const maxDuration = 60;

/** Without the database nothing can be stored or claimed, so the owner is emailed directly. */
async function requireDatabase() {
  let timer;
  try {
    const answered = (async () => (await connectDB()).connection.db.command({ ping: 1 }))();
    await Promise.race([
      answered,
      new Promise((_, reject) => (timer = setTimeout(() => reject(new Error("The database did not answer")), 10_000))),
    ]);
  } catch (error) {
    // This job runs four times an hour. Only the first run of the hour writes, to avoid a flood.
    if (new Date().getUTCMinutes() < 15 && mailConfigured()) {
      await emailOwner("The database can't be reached", [safeError(error).split("\n")[0]]).catch((mailError) =>
        console.error("That could not be emailed:", safeError(mailError)),
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// Called every 15 minutes by Vercel (see vercel.json), so that reminders arrive when no page is open.
export const GET = route(async (req) => {
  requireCronSecret(req);
  await requireDatabase();
  // Stops well before maxDuration, so that an email in progress can finish
  const { triggered } = await runReminderJob({ limit: 200, deadline: Date.now() + 25_000 });
  try {
    await checkJob("daily");
    await sendErrorReports();
  } catch (error) {
    await reportError("reminder job: emails to the owner", error);
  }
  await jobFinished("reminders");
  return NextResponse.json({ success: true, reminders: triggered });
});
