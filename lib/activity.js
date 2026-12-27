import ChatSession from "@/models/chatSession.model";
import { ConfidenceCoachSession } from "@/models/ConfidenceCoachSession";
import User from "@/models/User";
import UserAttempt from "@/models/UserAttempt";

export const DEFAULT_TIME_ZONE = "Asia/Kolkata";
const DAY_MS = 24 * 60 * 60 * 1000;
const dayFormats = new Map();

function dayFormat(timeZone) {
  if (!dayFormats.has(timeZone)) {
    dayFormats.set(timeZone, new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }));
  }
  return dayFormats.get(timeZone);
}

/** The date in a time zone (India unless given), as YYYY-MM-DD. */
export function dayOf(date, timeZone = DEFAULT_TIME_ZONE) {
  return dayFormat(timeZone).format(new Date(date));
}

export function isTimeZone(value) {
  if (typeof value !== "string" || !value || value.length > 64) return false;
  try {
    dayFormat(value);
    return true;
  } catch {
    return false;
  }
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

// A streak freeze is earned after this many practised days in a row, and covers one missed day
export const DAYS_PER_FREEZE = 5;
export const MAX_FREEZES = 2;

/**
 * Days practised in a row. A missed day uses up a freeze instead of ending the streak.
 * The current streak also counts when the last active day was yesterday, because today is not over yet.
 */
export function computeStreak(days, today = dayOf(Date.now())) {
  const numbers = [...new Set(days)].map((day) => Date.parse(day) / DAY_MS).sort((a, b) => a - b);
  const todayNumber = Date.parse(today) / DAY_MS;

  let longest = 0;
  let run = 0;
  let freezes = 0;
  let previous = null;
  for (const n of numbers) {
    const missed = previous === null ? 0 : n - previous - 1;
    if (previous !== null && missed <= freezes) {
      freezes -= missed;
      run += 1;
    } else {
      freezes = 0;
      run = 1;
    }
    if (run % DAYS_PER_FREEZE === 0) freezes = Math.min(MAX_FREEZES, freezes + 1);
    longest = Math.max(longest, run);
    previous = n;
  }

  // Whole days without practice since then, not counting today
  const missed = previous === null ? 0 : Math.max(0, todayNumber - previous - 1);
  if (previous === null || missed > freezes) return { current: 0, longest, freezes: 0 };
  return { current: run, longest, freezes: freezes - missed };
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

/** Every day the user practised in any of the four modules, as YYYY-MM-DD. */
export async function activeDays(userId, timeZone) {
  const distinctDays = (field) => [
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: field, timezone: timeZone } } } },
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
  return [...new Set(results.flat().map((r) => r._id).filter(Boolean))];
}

/** The time zone the user's days are counted in. */
export async function timeZoneOf(userId) {
  const user = await User.findById(userId).select("preferences.timeZone").lean();
  return user?.preferences?.timeZone || DEFAULT_TIME_ZONE;
}

export async function getStreak(userId) {
  const timeZone = await timeZoneOf(userId);
  return computeStreak(await activeDays(userId, timeZone), dayOf(Date.now(), timeZone));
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
