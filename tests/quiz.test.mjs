import assert from "node:assert/strict";
import { test } from "node:test";
import { aiRequests, api, load, model, newUser, setAiReply, together, User } from "./helpers/app.mjs";

const UserAttempt = await model("UserAttempt");
const ask = (token, body = {}) => api("POST", "inquizzo/ask", { token, body });
const evaluate = (token, body) => api("POST", "inquizzo/evaluate", { token, body: { sessionId: "s", ...body } });

async function askAbout(token, body) {
  setAiReply({ question: "Capital of France?", answer: "Paris" });
  return ask(token, body);
}

test("the answer stays hidden, and a question is scored once by the server", async () => {
  const user = await newUser();
  const other = await newUser();
  const question = await askAbout(user.token);
  assert.ok(question.questionId);
  assert.ok(!JSON.stringify(question).includes("Paris"));

  setAiReply({ isCorrect: true, explanation: "It is." });
  const body = { questionId: question.questionId, userAnswer: "paris", score: 9999 };
  assert.equal((await evaluate(other.token, body)).status, 404);
  const answers = await together(3, () => evaluate(user.token, body));
  assert.deepEqual(answers.map((a) => a.status).sort(), [200, 409, 409]);
  assert.equal(answers.find((a) => a.status === 200).result.score, 15);

  const { gameStats } = await User.findById(user.id);
  assert.equal(gameStats.totalScore, 15);
  assert.equal(gameStats.gamesPlayed, 1);
  assert.equal(await UserAttempt.countDocuments({ userId: user.id }), 1);
});

test("a timeout or skip reveals the answer for no points and without the AI", async () => {
  const { token } = await newUser();
  for (const outcome of ["timeout", "skip"]) {
    const { questionId } = await askAbout(token);
    aiRequests.length = 0;
    const { result } = await evaluate(token, { questionId, outcome });
    assert.equal(result.correctAnswer, "Paris");
    assert.equal(result.score, 0);
    assert.equal(aiRequests.length, 0);
  }
});

test("if the AI can't grade, the user can try the question again", async () => {
  const { token } = await newUser();
  const { questionId } = await askAbout(token);
  setAiReply("nonsense");
  assert.equal((await evaluate(token, { questionId, userAnswer: "x" })).status, 500);
  setAiReply({ isCorrect: false, explanation: "No." });
  assert.equal((await evaluate(token, { questionId, userAnswer: "x" })).status, 200);
});

test("without the AI, users get different stored questions on the same subject", async () => {
  const { token } = await newUser();
  const { default: hard } = await load("lib/question-bank/hard.json");
  setAiReply(null);
  const seen = [];
  for (let i = 0; i < 15; i++) {
    const { question } = await ask(token, { subject: "science", difficulty: "hard", seenQuestions: seen });
    assert.equal(hard.find((q) => q.question === question).domain, "Science");
    assert.ok(!seen.includes(question));
    seen.push(question);
  }
});

test("progress per topic counts the user's own answers", async () => {
  const user = await newUser();
  const other = await newUser();
  const topic = { subject: "science", category: "physics", subCategory: "mechanics", topic: "laws-of-motion" };
  for (const body of [topic, topic, { topic: "science" }]) {
    const { questionId } = await askAbout(user.token, body);
    await evaluate(user.token, { questionId, outcome: "skip" });
  }
  const progress = async ({ token }) => (await api("GET", "inquizzo/topic-progress", { token })).answered;
  assert.deepEqual(await progress(user), { "science/physics/mechanics/laws-of-motion": 2 });
  assert.deepEqual(await progress(other), {});
});

test("a saved quiz belongs to its user, whatever the request says", async () => {
  const user = await newUser();
  const other = await newUser();
  const body = { sessionId: "z", gameType: "voice", questionsAnswered: 3, userId: other.id, $set: { userId: other.id } };
  assert.equal((await api("POST", "inquizzo/active-session", { token: user.token, body })).status, 200);
  const saved = async ({ token }) => (await api("GET", "inquizzo/active-session", { token })).session;
  assert.equal((await saved(user)).questionsAnswered, 3);
  assert.equal(await saved(other), null);
});

test("bad input is refused politely", async () => {
  const { token } = await newUser();
  for (const body of [{}, { questionId: { $ne: null }, userAnswer: "a" }, { questionId: "x", userAnswer: "a" }]) {
    assert.equal((await evaluate(token, body)).status, 400);
  }
});
