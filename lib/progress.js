import { activeDays, computeStreak, countSessions, dayOf, DEFAULT_TIME_ZONE } from "@/lib/activity";
import { DEFAULT_PACE, moduleOrder, PACES, recommend } from "@/lib/personalize";
import ActiveQuizSession from "@/models/ActiveQuizSession";
import ChatSession from "@/models/chatSession.model";
import { ConfidenceCoachSession } from "@/models/ConfidenceCoachSession";
import UserAttempt from "@/models/UserAttempt";

const DAY_MS = 24 * 60 * 60 * 1000;

// Quizzes and lessons score their own points. These are for the two modules that don't.
export const XP_PER_COACH_POINT = 3; // a coach answer is scored 0-10
export const XP_PER_MENTOR_MESSAGE = 5;
export const MENTOR_MESSAGES_PER_DAY = 10;

/**
 * XP per day, worked out from the saved practice, so older activity counts too.
 * A video's quiz can be retaken, but each of its questions gives XP only once.
 */
async function xpByDay(userId, timeZone) {
  const day = (field) => ({ $dateToString: { format: "%Y-%m-%d", date: field, timezone: timeZone } });
  const [attempts, coach, mentor] = await Promise.all([
    UserAttempt.aggregate([
      { $match: { userId } },
      { $sort: { timestamp: 1 } },
      {
        $group: {
          _id: {
            $cond: [{ $eq: ["$gameType", "mcq"] }, { question: "$question" }, "$_id"],
          },
          score: { $max: "$score" },
          timestamp: { $first: "$timestamp" },
        },
      },
      { $group: { _id: day("$timestamp"), xp: { $sum: "$score" } } },
    ]),
    ConfidenceCoachSession.aggregate([
      { $match: { userId } },
      { $group: { _id: day("$completedAt"), xp: { $sum: { $multiply: ["$score", XP_PER_COACH_POINT] } } } },
    ]),
    ChatSession.aggregate([
      { $match: { userId } },
      { $unwind: "$messages" },
      { $match: { "messages.role": "user", "messages.timestamp": { $type: "date" } } },
      { $group: { _id: day("$messages.timestamp"), messages: { $sum: 1 } } },
    ]),
  ]);

  const days = new Map();
  const add = (key, xp) => days.set(key, (days.get(key) || 0) + Math.round(xp));
  for (const row of [...attempts, ...coach]) add(row._id, row.xp);
  for (const row of mentor) add(row._id, Math.min(row.messages, MENTOR_MESSAGES_PER_DAY) * XP_PER_MENTOR_MESSAGE);
  return days;
}

async function unfinishedWork(userId) {
  const sessions = await ActiveQuizSession.find({ userId }).select("moduleId questionsAnswered config.domain title").lean();
  const quiz = sessions.find((s) => s.moduleId === "inQuizzo" && s.questionsAnswered > 0 && s.questionsAnswered < 10);
  if (quiz) {
    return {
      module: "inQuizzo",
      route: quiz.config?.domain ? "/inquizzo/QuizDomainSelection" : "/inquizzo/RandomQuiz?resume=true",
      label: `Your quiz is at question ${quiz.questionsAnswered} of 10.`,
    };
  }
  if (sessions.some((s) => s.moduleId === "microLearning")) {
    return { module: "microLearning", route: "/micro-learning/quiz", label: "You have a lesson in progress." };
  }
  return null;
}

/** Everything the "what should I do next?" card and the end-of-session screen show. */
export async function getProgress(user, now = Date.now()) {
  const userId = user._id;
  const preferences = user.preferences ?? {};
  const timeZone = preferences.timeZone || DEFAULT_TIME_ZONE;
  const today = dayOf(now, timeZone);
  // Noon, so that stepping back whole days never skips a date when the clocks change
  const noon = Date.parse(`${today}T12:00:00Z`);
  const lastSevenDays = Array.from({ length: 7 }, (_, i) => new Date(noon - (6 - i) * DAY_MS).toISOString().slice(0, 10));

  const [days, xp, weekCounts, recentCounts, unfinished] = await Promise.all([
    activeDays(userId, timeZone),
    xpByDay(userId, timeZone),
    countSessions(userId, new Date(now - 7 * DAY_MS)),
    countSessions(userId, new Date(now - DAY_MS)),
    unfinishedWork(userId),
  ]);
  const practised = new Set(days);
  // The last 24 hours, narrowed to nothing when there was no practice today
  const todayCounts = practised.has(today) ? recentCounts : {};
  const goal = PACES[preferences.pace]?.goal ?? PACES[DEFAULT_PACE].goal;

  return {
    preferences: {
      goal: preferences.goal || null,
      area: preferences.area || null,
      pace: preferences.pace || DEFAULT_PACE,
      style: preferences.style || "gentle",
      mentor: preferences.mentor || "male",
      timeZone: preferences.timeZone || null,
    },
    onboarded: Boolean(preferences.onboardedAt),
    xp: { today: xp.get(today) || 0, goal, total: [...xp.values()].reduce((sum, n) => sum + n, 0) },
    streak: computeStreak(days, today),
    week: lastSevenDays.map((date) => ({
      date,
      label: "SMTWTFS"[new Date(`${date}T12:00:00Z`).getUTCDay()],
      active: practised.has(date),
      today: date === today,
    })),
    next: recommend({ goal: preferences.goal, unfinished, today: todayCounts, week: weekCounts }),
    moduleOrder: moduleOrder(preferences.goal),
  };
}
