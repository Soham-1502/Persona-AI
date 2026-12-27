import { timeZoneOf } from "@/lib/activity";
import { eraseChat } from "@/lib/erase-chats";
import ChatSession from "@/models/chatSession.model";
import Notification from "@/models/notification.model";
import Reminder from "@/models/reminder.model";

/**
 * Erases what was only hidden when it was deleted: chats that still have text, and reminders.
 * Only items marked as deleted are touched, so it is safe to run again.
 */
export async function eraseDeleted() {
    const withText = { isDeleted: true, $or: [{ title: { $nin: ["", null] } }, { "messages.text": { $exists: true } }] };
    for (const userId of await ChatSession.distinct("userId", withText)) {
        await ChatSession.updateMany(
            { ...withText, userId },
            eraseChat(await timeZoneOf(userId)),
            { updatePipeline: true, timestamps: false },
        );
    }

    const reminders = await Reminder.distinct("_id", { isDeleted: true });
    await Notification.deleteMany({ reminderId: { $in: reminders } });
    await Reminder.deleteMany({ _id: { $in: reminders }, isDeleted: true });
}
