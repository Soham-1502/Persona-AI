import connectDB from "@/lib/db";
import { dueText } from "@/lib/due-text";
import { mailConfigured, sendMail, simpleEmail } from "@/lib/mailer";
import { sendInAppNotification } from "@/lib/notifications";
import { sendPush } from "@/lib/push";
import Notification from "@/models/notification.model";
import Reminder from "@/models/reminder.model";
import User from "@/models/User";
import { safeError } from "@/lib/safe-error";

// Later than this, only the site tells: a pile of old reminders must not arrive by email or push
const TOO_LATE = 24 * 60 * 60 * 1000;

const dueBefore = (now) => ({
  date: { $lte: now },
  status: "pending",
  isDeleted: false,
  notifiedAt: null, // a reminder rings once, until it gets a new time
});

export async function hasDueReminders(userId) {
  return Boolean(await Reminder.exists({ userId, ...dueBefore(new Date()) }));
}

/**
 * Delivers due reminders, for one user or for everyone.
 * Each reminder is claimed before it is sent, so two runs at the same time never send it twice.
 */
export async function runReminderJob({ userId, limit = 50, deadline = Infinity } = {}) {
  await connectDB();
  let triggered = 0;
  const failed = [];

  while (triggered < limit && Date.now() < deadline) {
    const now = new Date();
    const reminder = await Reminder.findOneAndUpdate(
      {
        ...(userId && { userId }),
        ...(failed.length && { _id: { $nin: failed } }),
        ...dueBefore(now),
      },
      { $set: { notifiedAt: now } }, // ringing doesn't complete it: only the user does
      { sort: { date: 1 }, returnDocument: "after" },
    );
    if (!reminder) break;

    try {
      await sendInAppNotification({
        userId: reminder.userId,
        title: "Reminder",
        message: `⏰ ${reminder.title}`,
        module: reminder.module,
        type: "reminder",
        reminderId: reminder._id,
      });
    } catch (error) {
      // Put it back for the next run and go on with the others
      console.error(`Reminder ${reminder._id} could not be delivered:`, safeError(error));
      failed.push(reminder._id);
      await Reminder.updateOne(
        { _id: reminder._id },
        { $set: { notifiedAt: null } },
      );
      continue;
    }
    triggered++;
    // Deleted while it was being sent: its notification must not stay behind
    if (!(await Reminder.exists({ _id: reminder._id }))) {
      await Notification.deleteMany({ reminderId: reminder._id });
      continue;
    }
    if (now - reminder.date <= TOO_LATE) await sendOutsideApp(reminder);
  }

  return { triggered };
}

// Push and email are extras: a failure here must not repeat the in-app notification
async function sendOutsideApp(reminder) {
  try {
    const user = await User.findById(reminder.userId).select("email settings pushSubscriptions preferences.timeZone");
    if (!user) return;
    const due = dueText(reminder.date, user.preferences?.timeZone);
    await sendPush(user, { title: "Reminder", body: `${reminder.title}\n${due}`, url: "/dashboard" });
    if (user.settings.reminderEmails && mailConfigured()) {
      await sendMail({
        to: user.email,
        subject: `Reminder: ${reminder.title}`,
        html: simpleEmail("Your reminder", [reminder.title, reminder.description, due].filter(Boolean)),
      });
    }
  } catch (error) {
    console.error(`Reminder ${reminder._id} was not sent by push or email:`, safeError(error));
  }
}
