import assert from "node:assert/strict";
import { test } from "node:test";
import { api, load, model, newUser } from "./helpers/app.mjs";

const Coach = await model("ConfidenceCoachSession", "ConfidenceCoachSession");
const ChatSession = await model("chatSession.model");
const { computeStreak, dayOf, startOfDay } = await load("lib/activity.js");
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
