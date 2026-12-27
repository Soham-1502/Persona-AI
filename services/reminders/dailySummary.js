import { dayOf } from "@/lib/activity";
import { getInsights } from "@/lib/insights";
import { mailConfigured, sendMail, simpleEmail } from "@/lib/mailer";
import Reminder from "@/models/reminder.model";
import User from "@/models/User";
import { reportError } from "@/lib/report-error";

/** Emails the daily summary to everyone who asked for it, at most once per day each. */
export async function sendDailySummaries({ limit = 200, deadline = Infinity } = {}) {
  if (!mailConfigured()) return { sent: 0 };
  const today = dayOf(Date.now());
  let sent = 0;

  while (sent < limit && Date.now() < deadline) {
    const user = await User.findOneAndUpdate(
      { "settings.reminderEmails": true, isActive: true, lastSummaryDay: { $ne: today } },
      { $set: { lastSummaryDay: today } },
      { returnDocument: "after" },
    ).select("email firstName");
    if (!user) break;

    try {
      const { streak, counts, insights } = await getInsights(user._id);
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      const now = new Date();
      const countOpen = (date) => Reminder.countDocuments({ userId: user._id, status: "pending", isDeleted: false, date });
      const [upcoming, overdue] = await Promise.all([
        countOpen({ $gte: now, $lte: new Date(now.getTime() + 24 * 60 * 60 * 1000) }),
        countOpen({ $lt: now }),
      ]);
      const reminderLines = [
        upcoming && `Reminders due in the next 24 hours: ${upcoming}.`,
        overdue && `Overdue reminders: ${overdue}.`,
      ].filter(Boolean);
      await sendMail({
        to: user.email,
        subject: "Your PersonaAI daily summary",
        html: simpleEmail(`Hello ${user.firstName}`, [
          `Sessions this week: ${total}. Current streak: ${streak.current} day${streak.current === 1 ? "" : "s"}.`,
          insights.suggestion,
          ...(reminderLines.length ? reminderLines : ["You have no reminders due today."]),
        ]),
      });
      sent++;
    } catch (error) {
      await reportError("daily job: a summary email", error);
    }
  }
  return { sent };
}
