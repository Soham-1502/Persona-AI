import ChatSession from "@/models/chatSession.model";
import { ConfidenceCoachSession } from "@/models/ConfidenceCoachSession";
import UserAttempt from "@/models/UserAttempt";

const TIME_ZONE = "Asia/Kolkata";
const DAY_MS = 24 * 60 * 60 * 1000;
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** The date in India, as YYYY-MM-DD. */
export function dayOf(date) {
  return dayFormat.format(new Date(date));
}

/** Midnight in India, `daysAgo` days back. */
export function startOfDay(daysAgo = 0) {
  return new Date(`${dayOf(Date.now() - daysAgo * DAY_MS)}T00:00:00+05:30`);
}

/** How many calendar days a period of the dashboards covers. Unknown names mean "last7". */
export function periodDays(range) {
  return range === "today" ? 1 : range === "last30" ? 30 : 7;
}

/** Where a period starts: midnight in India, with today as its last day. */
export function periodStart(range) {
  return startOfDay(periodDays(range) - 1);
}

/**
 * Consecutive days with activity. The current streak also counts when the last
 * active day was yesterday, because today is not over yet.
 */
export function computeStreak(days, today = dayOf(Date.now())) {
  const numbers = [...new Set(days)].map((day) => Date.parse(day) / DAY_MS).sort((a, b) => a - b);
  const todayNumber = Date.parse(today) / DAY_MS;

  let longest = 0;
  let run = 0;
  let previous = null;
  for (const n of numbers) {
    run = n - previous === 1 && previous !== null ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = n;
  }
  const current = previous !== null && todayNumber - previous <= 1 ? run : 0;
  return { current, longest };
}

/**
 * The mentor chats, not deleted, that the user wrote in between `start` and `end`, each with the
 * time of the last such message. `updatedAt` isn't used: it moves with every change to a chat.
 */
export function chatsUsed(userId, start, end) {
  const inPeriod = { $gte: start, ...(end && { $lt: end }) };
  return ChatSession.aggregate([
    { $match: { userId, isDeleted: { $ne: true }, "messages.timestamp": inPeriod } },
    { $unwind: "$messages" },
    { $match: { "messages.role": "user", "messages.timestamp": inPeriod } },
    { $group: { _id: "$_id", sessionId: { $first: "$sessionId" }, lastUsed: { $max: "$messages.timestamp" } } },
  ]);
}

/** Every day the user practised in any of the four modules. */
export async function getStreak(userId) {
  const distinctDays = (field) => [
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: field, timezone: TIME_ZONE } } } },
  ];
  const results = await Promise.all([
    UserAttempt.aggregate([{ $match: { userId } }, ...distinctDays("$timestamp")]),
    ConfidenceCoachSession.aggregate([{ $match: { userId } }, ...distinctDays("$completedAt")]),
    // Deleted chats too: the practice happened, so deleting one doesn't break the streak
    ChatSession.aggregate([
      { $match: { userId } },
      { $unwind: "$messages" },
      { $match: { "messages.role": "user", "messages.timestamp": { $type: "date" } } },
      ...distinctDays("$messages.timestamp"),
    ]),
  ]);
  return computeStreak(results.flat().map((r) => r._id).filter(Boolean));
}

/** Sessions per module since a date. */
export async function countSessions(userId, since) {
  const [attempts, socialMentor, confidenceCoach] = await Promise.all([
    UserAttempt.aggregate([
      { $match: { userId, timestamp: { $gte: since } } },
      { $group: { _id: { module: "$moduleId", session: "$sessionId" } } },
      { $group: { _id: "$_id.module", count: { $sum: 1 } } },
    ]),
    chatsUsed(userId, since),
    ConfidenceCoachSession.countDocuments({ userId, completedAt: { $gte: since } }),
  ]);
  const byModule = Object.fromEntries(attempts.map((a) => [a._id, a.count]));
  return {
    inQuizzo: byModule.inQuizzo || 0,
    microLearning: byModule.microLearning || 0,
    socialMentor: socialMentor.length,
    confidenceCoach,
  };
}
