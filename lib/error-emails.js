/** The emails that tell the owner (EMAIL_USER) when something breaks. */
import { DEFAULT_TIME_ZONE } from "@/lib/activity";
import { releaseSlot, takeSlot } from "@/lib/api";
import { mailConfigured, sendMail, simpleEmail } from "@/lib/mailer";
import { safeError } from "@/lib/safe-error";
import ErrorReport from "@/models/ErrorReport";
import JobRun from "@/models/JobRun";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// The Gmail account also sends the sign-up codes, so these emails are held to a few a day
const EMAILS_A_DAY = 10;
const BROWSER_ONLY_A_DAY = 3;

const when = (date) =>
  `${new Intl.DateTimeFormat("en-GB", { timeZone: DEFAULT_TIME_ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(date)} India time`;

export async function emailOwner(subject, lines) {
  await sendMail({
    to: process.env.EMAIL_USER,
    subject: `PersonaAI: ${subject}`,
    html: simpleEmail(subject, lines, "Sent by PersonaAI to the address it sends from."),
  });
}

const line = (row) => {
  const [message, frame] = row.text.split("\n");
  const kind = row.source === "browser" ? "Browser error" : "Server error";
  return `${kind} at ${row.place}: ${message}${frame ? ` (${frame})` : ""}. Count: ${row.count}. Last seen: ${when(row.lastSeen)}.`;
};

/** One email with the kinds of errors that are new, or that happened again after a day. */
export async function sendErrorReports() {
  if (!mailConfigured()) return;
  const now = new Date();
  const due = { pending: true, $or: [{ emailedAt: null }, { emailedAt: { $lt: new Date(now - DAY) } }] };
  // "server" sorts after "browser", so server errors come first
  const found = await ErrorReport.find(due).sort({ source: -1, firstSeen: 1 }).limit(50).lean();

  // Claimed before sending, so that two runs never email the same
  const claimed = [];
  for (const row of found) {
    const result = await ErrorReport.updateOne(
      { _id: row._id, pending: true, emailedAt: row.emailedAt },
      { $set: { pending: false, emailedAt: now } },
    );
    if (result.modifiedCount) claimed.push(row);
  }
  if (!claimed.length) return;

  const release = () =>
    Promise.all(
      claimed.map((row) =>
        ErrorReport.updateOne({ _id: row._id, emailedAt: now }, { $set: { pending: true, emailedAt: row.emailedAt } }),
      ),
    );

  const limits = [["error-mail", EMAILS_A_DAY]];
  if (claimed.every((row) => row.source === "browser")) limits.unshift(["error-mail-browser", BROWSER_ONLY_A_DAY]);
  const taken = [];
  for (const [key, limit] of limits) {
    if (!(await takeSlot(key, limit, DAY / 1000))) return release();
    taken.push(key);
  }

  try {
    const kinds = claimed.length === 1 ? "1 new error" : `${claimed.length} new errors`;
    await emailOwner(kinds, claimed.map(line));
  } catch (error) {
    // Logged only: storing it would be one more error to email
    console.error("Error reports could not be emailed:", safeError(error));
    await release();
    await Promise.all(taken.map((key) => releaseSlot(key, DAY / 1000)));
  }
}

const JOBS = { reminders: { name: "reminder job", limit: 2 * HOUR }, daily: { name: "daily job", limit: 26 * HOUR } };

export const jobFinished = (job) => JobRun.updateOne({ _id: job }, { $set: { finishedAt: new Date() } }, { upsert: true });

/** Emails the owner, at most once a day, when the other job has stopped. Silent before its first run. */
export async function checkJob(job) {
  if (!mailConfigured()) return;
  const { name, limit } = JOBS[job];
  const now = new Date();
  const stopped = await JobRun.findOneAndUpdate(
    {
      _id: job,
      finishedAt: { $lt: new Date(now - limit) },
      $or: [{ alertedAt: null }, { alertedAt: { $lt: new Date(now - DAY) } }],
    },
    { $set: { alertedAt: now } },
  );
  if (!stopped) return;
  try {
    await emailOwner(`The ${name} has stopped`, [
      `The ${name} last finished at ${when(stopped.finishedAt)}. Check the schedules and the logs in Vercel.`,
    ]);
  } catch (error) {
    console.error("The alert about a stopped job could not be emailed:", safeError(error));
    await JobRun.updateOne({ _id: job, alertedAt: now }, { $set: { alertedAt: stopped.alertedAt } });
  }
}
