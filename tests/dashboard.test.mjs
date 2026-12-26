import assert from "node:assert/strict";
import { test } from "node:test";
import { api, load, model, newUser } from "./helpers/app.mjs";

const Coach = await model("ConfidenceCoachSession", "ConfidenceCoachSession");
const ChatSession = await model("chatSession.model");
const Attempt = await model("UserAttempt");
const { computeStreak, dayOf, periodStart, startOfDay } = await load("lib/activity.js");
const { getInsights } = await load("lib/insights.js");
const DAY = 24 * 60 * 60 * 1000;
const live = ({ token }) => api("GET", "dashboard/live-data", { token });

test("the streak counts days in a row, up to today or yesterday", () => {
  const streak = (...days) => computeStreak(days, "2026-03-02");
  assert.deepEqual(streak(), { current: 0, longest: 0, freezes: 0 });
  assert.deepEqual(streak("2026-03-02", "2026-03-01", "2026-02-28", "2026-02-20"), { current: 3, longest: 3, freezes: 0 });
  assert.equal(streak("2026-03-01", "2026-02-28").current, 2);
  assert.equal(streak("2026-02-28", "2026-02-27").current, 0);
  assert.deepEqual(streak("2026-01-01", "2026-01-02", "2026-03-02"), { current: 1, longest: 2, freezes: 0 });
});

test("days start at midnight in India", () => {
  assert.equal(dayOf("2026-03-01T19:00:00Z"), "2026-03-02");
  assert.equal(startOfDay(0).toISOString().slice(11, 19), "18:30:00");
});

test("a new user has no score instead of an invented one", async () => {
  const data = await live(await newUser());
  assert.equal(data.confidenceScore, null);
  assert.equal(data.currentStreak, 0);
  assert.equal(data.totalSessions, 0);
});

test("scores count coach sessions in both periods and leave mentor chats out", async () => {
  const user = await newUser();
  const coach = (sessionId, daysAgo, score) =>
    Coach.create({
      userId: user.id, sessionId, question: "q", userAnswer: "a", score, timeTaken: 1,
      completedAt: new Date(Date.now() - daysAgo * DAY),
    });
  await coach("today", 0, 9);
  await coach("yesterday", 1, 2);
  await coach("last week", 9, 9);
  const message = { role: "user", text: "x", timestamp: new Date(Date.now() - 2 * DAY) };
  await ChatSession.create({ userId: user.id, sessionId: "chat", messages: [message] });

  const data = await live(user);
  assert.equal(data.confidenceScore, 50);
  assert.equal(data.prevConfidenceScore, 100);
  assert.equal(data.totalSessions, 3);
  assert.equal(data.currentStreak, 3);

  const { insights } = await api("GET", "dashboard/insights", { token: user.token });
  assert.match(insights.pattern, /most active in Confidence Coach/);
});

// One InQuizzo answer, `ms` after the start of today in India
let answers = 0;
const answer = (user, ms, extra = {}) =>
  Attempt.create({
    userId: user.id, username: "u", sessionId: "quiz", moduleId: "inQuizzo", gameType: "voice",
    questionId: `q${++answers}`, question: "q", userAnswer: "a", correctAnswer: "a",
    isCorrect: true, score: 10, difficulty: "easy", timeTaken: 1,
    timestamp: new Date(startOfDay(0).getTime() + ms), ...extra,
  });
const stats = ({ token }, range) => api("GET", "inquizzo/dashboard-stats", { token, query: `?range=${range}` });
const liveFor = ({ token }, range) => api("GET", "dashboard/live-data", { token, query: `?range=${range}` });

test("a period is made of whole days in India", () => {
  assert.equal(periodStart("today").getTime(), startOfDay(0).getTime());
  assert.equal(periodStart("last7").getTime(), startOfDay(6).getTime());
  assert.equal(periodStart("last30").getTime(), startOfDay(29).getTime());
  assert.equal(periodStart("anything").getTime(), startOfDay(6).getTime());
});

test("both dashboards count the same answers in every period", async () => {
  const user = await newUser();
  await answer(user, 0);
  await answer(user, -60 * 1000, { isCorrect: false }); // just before midnight
  await answer(user, -6 * DAY);
  await answer(user, -6 * DAY - 60 * 1000, { isCorrect: false });
  await answer(user, -29 * DAY);
  await answer(user, -29 * DAY - 60 * 1000);

  for (const [range, count, accuracy] of [["today", 1, 100], ["last7", 3, 67], ["last30", 5, 60]]) {
    for (const found of [(await liveFor(user, range)).stats, (await stats(user, range)).stats]) {
      assert.equal(found.questsAnswered, count, range);
      assert.equal(found.accuracyRate, accuracy, range);
    }
  }
  assert.equal((await stats(user, "last7")).stats.questsChangeTag, "+3 in the last 7 days");
  assert.equal((await stats(user, "last30")).stats.accuracyTag, "Last 30 Days Average");
});

test("recent activity shows the date in India", async () => {
  const user = await newUser();
  await answer(user, 60 * 1000); // already today in India, still yesterday in UTC
  const [row] = (await stats(user, "today")).recentActivity;
  const today = new Date(`${dayOf(Date.now())}T12:00:00Z`);
  assert.equal(row.date, today.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }));
});

const chat = (user, sessionId, daysAgo, extra = {}) =>
  ChatSession.create({
    userId: user.id, sessionId,
    messages: [{ role: "user", text: "x", timestamp: new Date(startOfDay(daysAgo).getTime() + 1000) }],
    ...extra,
  });
const insightCounts = async ({ id }) => (await getInsights(id)).counts;

test("a chat counts on the day it was used, however late it was changed", async () => {
  const user = await newUser();
  await chat(user, "old", 9); // updatedAt is now, as after archiving it before this was fixed
  // A later reply from the mentor isn't the user using the chat
  await ChatSession.updateOne({ sessionId: "old" }, { $push: { messages: { role: "ai", text: "y", timestamp: new Date() } } });

  assert.equal((await liveFor(user, "today")).totalSessions, 0);
  const week = await liveFor(user, "last7");
  assert.equal(week.totalSessions, 0);
  assert.equal(week.prevTotalSessions, 1);
  assert.equal((await insightCounts(user)).socialMentor, 0);
  const month = await liveFor(user, "last30");
  assert.equal(month.currentSessions[0].date, dayOf(startOfDay(9)));
});

test("a deleted chat leaves the counts, chart and insights, but not the streak", async () => {
  const user = await newUser();
  await chat(user, "kept", 0);
  await chat(user, "gone", 1);
  await api("DELETE", "mentor/history", { token: user.token, query: "?sessionId=gone" });

  const data = await liveFor(user, "last7");
  assert.equal(data.totalSessions, 1);
  assert.equal(data.currentSessions.length, 1);
  assert.equal(data.moduleProgress.socialMentorSessionsVal, 1);
  assert.equal((await insightCounts(user)).socialMentor, 1);
  assert.equal(data.currentStreak, 2);
});

test("quizzes and sessions are counted, not answers", async () => {
  const user = await newUser();
  await answer(user, 0, { sessionId: "one" });
  await answer(user, 1000, { sessionId: "one" });
  await answer(user, 2000, { sessionId: "one", isCorrect: false });
  await answer(user, -DAY, { sessionId: "two" });
  await answer(user, 3000, { sessionId: "two" }); // continued today
  await answer(user, 4000, { sessionId: "lesson", moduleId: "microLearning" });
  await answer(user, -8 * DAY, { sessionId: "old" });
  await answer(user, -8 * DAY, { sessionId: "old" });
  await chat(user, "sessions-chat", 0);

  const data = await liveFor(user, "last7");
  assert.equal(data.voiceQuizCount, 2);
  assert.equal(data.prevVoiceQuizCount, 1);
  assert.equal(data.totalSessions, 4);
  assert.equal(data.prevTotalSessions, 1);
  assert.equal(data.currentSessions.length, data.totalSessions);
  assert.equal(data.currentSessions.find((s) => s.sessionId === "two").date, dayOf(Date.now()));
  assert.equal(data.confidenceScore, 83); // 5 of 6 answers
  assert.equal("previousSessions" in data, false);
  assert.equal(data.moduleProgress.questionsLabel, "5");
  assert.equal(data.moduleProgress.scoreLabel, "50");
  assert.equal(data.moduleProgress.questionsProgress, 5);
});

test("deleting a chat leaves the streak as it was, and takes it out of the counts", async () => {
  // One user on India time, and one far from it
  for (const timeZone of [undefined, "America/New_York"]) {
    const user = await newUser(timeZone && { preferences: { timeZone } });
    const sessionId = `days-${timeZone}`;
    // Written on several days, once just after midnight in India
    const messages = [0, 1, 2].map((ago) => ({ role: "user", text: "x", timestamp: new Date(startOfDay(ago).getTime() + 60000) }));
    await ChatSession.create({ userId: user.id, sessionId, messages });
    const before = await liveFor(user, "last7");
    assert.ok(before.currentStreak >= 2);
    assert.equal(before.totalSessions, 1);

    await api("DELETE", "mentor/history", { token: user.token, query: `?sessionId=${encodeURIComponent(sessionId)}` });
    const after = await liveFor(user, "last7");
    assert.equal(after.currentStreak, before.currentStreak, timeZone);
    assert.equal(after.totalSessions, 0);
    assert.equal((await insightCounts(user)).socialMentor, 0);
  }
});
