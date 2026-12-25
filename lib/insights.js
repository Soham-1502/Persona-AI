import { countSessions, getStreak, startOfDay } from "@/lib/activity";
import { MODULE_ROUTES } from "@/lib/moduleConfig";

const LABELS = {
  inQuizzo: "InQuizzo",
  confidenceCoach: "Confidence Coach",
  socialMentor: "Social Mentor",
  microLearning: "Micro-Learning",
};

/** Text for the dashboard insights card and the daily summary email. */
export async function getInsights(userId) {
  const [counts, streak] = await Promise.all([countSessions(userId, startOfDay(6)), getStreak(userId)]);
  return { streak, counts, insights: describe(counts, streak) };
}

function describe(counts, streak) {
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const [topId, topCount] = sorted[0];
  const [leastId, leastCount] = sorted.at(-1);
  const top = LABELS[topId];
  const least = LABELS[leastId];

  let pattern = "Start your first session to see your activity pattern!";
  if (topCount > 0) {
    pattern = `You're most active in ${top}`;
    pattern += leastCount < topCount ? `, while ${least} has the fewest sessions this week.` : ".";
  }

  const snapshot = [];
  if (topCount > 0) snapshot.push(`Top module • ${top}`);
  if (streak.current > 0) snapshot.push(`Streak • ${streak.current} day${streak.current === 1 ? "" : "s"}`);
  const total = sorted.reduce((sum, [, count]) => sum + count, 0);
  if (total > 0) snapshot.push(`This week • ${total} session${total === 1 ? "" : "s"}`);

  let suggestion = "Keep up the great work! Try a new module today.";
  let suggestionId = null;
  if (leastCount === 0) {
    suggestion = `You haven't used ${least} this week. Start a quick session!`;
    suggestionId = leastId;
  } else if (leastCount < topCount / 2) {
    suggestion = `Start a ${least} session to balance your practice.`;
    suggestionId = leastId;
  }

  return {
    pattern,
    snapshot,
    suggestion,
    suggestionModule: suggestionId && LABELS[suggestionId],
    suggestionRoute: suggestionId && MODULE_ROUTES[suggestionId],
  };
}
