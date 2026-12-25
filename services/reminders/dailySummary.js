import { dayOf } from "@/lib/activity";
import { getInsights } from "@/lib/insights";
import { mailConfigured, sendMail, simpleEmail } from "@/lib/mailer";
import Reminder from "@/models/reminder.model";
import User from "@/models/User";

/** Emails the daily summary to everyone who asked for it, at most once per day each. */
export async function sendDailySummaries({ limit = 200 } = {}) {
  if (!mailConfigured()) return { sent: 0 };
  const today = dayOf(Date.now());
  const deadline = Date.now() + 45_000; // stay inside the serverless time limit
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
      const upcoming = await Reminder.countDocuments({
        userId: user._id,
        status: "pending",
        isDeleted: false,
        date: { $lte: new Date(Date.now() + 24 * 60 * 60 * 1000) },
      });
      await sendMail({
        to: user.email,
        subject: "Your PersonaAI daily summary",
        html: simpleEmail(`Hello ${user.firstName}`, [
          `Sessions this week: ${total}. Current streak: ${streak.current} day${streak.current === 1 ? "" : "s"}.`,
          insights.suggestion,
          upcoming ? `Reminders due in the next 24 hours: ${upcoming}.` : "You have no reminders due today.",
        ]),
      });
      sent++;
    } catch (error) {
      console.error("Daily summary failed:", error.message);
    }
  }
  return { sent };
}
