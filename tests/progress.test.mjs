import assert from "node:assert/strict";
import { test } from "node:test";
import { api, load, mails, model, newNetwork, newUser, User } from "./helpers/app.mjs";

const Coach = await model("ConfidenceCoachSession", "ConfidenceCoachSession");
const ChatSession = await model("chatSession.model");
const UserAttempt = await model("UserAttempt");
const { computeStreak } = await load("lib/activity.js");
const { recommend } = await load("lib/personalize.js");

const days = (from, count) =>
  Array.from({ length: count }, (_, i) => new Date(Date.parse(from) + i * 86400000).toISOString().slice(0, 10));

test("five days in a row earn a freeze that covers one missed day", () => {
  const five = days("2026-03-01", 5); // 1st to 5th
  assert.deepEqual(computeStreak(five, "2026-03-05"), { current: 5, longest: 5, freezes: 1 });
  // The 6th was missed: the freeze is used, and the streak goes on
  assert.deepEqual(computeStreak(five, "2026-03-07"), { current: 5, longest: 5, freezes: 0 });
  assert.deepEqual(computeStreak([...five, "2026-03-07"], "2026-03-07"), { current: 6, longest: 6, freezes: 0 });
  // Two missed days need two freezes
  assert.equal(computeStreak(five, "2026-03-08").current, 0);
  assert.equal(computeStreak(days("2026-03-01", 10), "2026-03-13").current, 10);
});

test("freezes don't pile up past two, and a short streak has none", () => {
  assert.equal(computeStreak(days("2026-03-01", 30), "2026-03-30").freezes, 2);
  assert.equal(computeStreak(days("2026-03-01", 4), "2026-03-06").current, 0);
});

test("unfinished work is suggested first, then the goal's module if not used today", () => {
  assert.equal(recommend({ goal: "social" }).module, "socialMentor");
  assert.equal(recommend({ goal: "learning" }).module, "inQuizzo");
  assert.notEqual(recommend({ goal: "social", today: { socialMentor: 1 } }).module, "socialMentor");
  const unfinished = { module: "inQuizzo", route: "/inquizzo/RandomQuiz?resume=true", label: "At question 3." };
  assert.equal(recommend({ goal: "social", unfinished }).route, unfinished.route);
});

test("choices are saved, checked, and change what is suggested", async () => {
  const user = await newUser();
  const get = () => api("GET", "progress", { token: user.token });
  const patch = (body) => api("PATCH", "preferences", { token: user.token, body });

  assert.equal((await get()).onboarded, false);
  for (const bad of [{}, { goal: "nothing" }, { goal: "constructor" }, { isActive: false }, { timeZone: "Mars/Base" }, { onboarded: false }]) {
    assert.equal((await patch(bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await api("PATCH", "preferences", { body: { goal: "social" } })).status, 401);

  await patch({ goal: "social", pace: "casual", mentor: "female", timeZone: "Europe/Paris", onboarded: true });
  const progress = await get();
  assert.equal(progress.onboarded, true);
  assert.equal(progress.xp.goal, 30);
  assert.equal(progress.next.module, "socialMentor");
  assert.equal(progress.preferences.mentor, "female");
  assert.equal(progress.week.length, 7);
  assert.equal((await User.findById(user.id)).preferences.timeZone, "Europe/Paris");
});

test("XP comes from all modules, and a retaken quiz question counts once", async () => {
  const user = await newUser();
  const attempt = (sessionId, gameType, question, score) =>
    UserAttempt.create({
      userId: user.id, username: "u", sessionId, gameType, question, score,
      moduleId: gameType === "mcq" ? "microLearning" : "inQuizzo",
      userAnswer: "a", correctAnswer: "a", isCorrect: true,
    });
  await attempt("s1", "voice", "quiz question", 7);
  await attempt("s2", "mcq", "lesson question", 10);
  await attempt("s3", "mcq", "lesson question", 10);
  await Coach.create({ userId: user.id, sessionId: "xp-coach", question: "q", userAnswer: "a", score: 8, timeTaken: 1 });
  const messages = Array.from({ length: 14 }, (_, i) => ({ id: `${i}`, role: "user", text: "hi", timestamp: new Date() }));
  await ChatSession.create({ userId: user.id, sessionId: "xp-chat", messages });

  const { xp, streak } = await api("GET", "progress", { token: user.token });
  // 7 quiz + 10 lesson + 8x3 coach + 10 mentor messages x5 (the daily limit)
  assert.equal(xp.today, 91);
  assert.equal(xp.total, 91);
  assert.equal(streak.current, 1);
});

test("email and password are enough to register, and two alike get different usernames", async () => {
  const register = async (email) => {
    const started = await api("POST", "auth/register", { body: { email, password: "secret12" }, headers: newNetwork() });
    assert.equal(started.status, 201);
    const code = mails.at(-1).subject.match(/\d{6}/)[0];
    return api("POST", "auth/verify-signup", { body: { signupId: started.signupId, code }, headers: newNetwork() });
  };
  const first = await register("jane.doe@one.com");
  const second = await register("jane.doe@two.com");
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal(first.user.username, "janedoe");
  assert.equal(first.user.firstName, "Jane");
  assert.notEqual(second.user.username, "janedoe");
  const short = await register("9@three.com");
  assert.equal(short.status, 201);
  assert.match(short.user.username, /^[a-z0-9_]{3,20}$/);
});
