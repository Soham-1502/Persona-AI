// Quiz questions and answers go to one AI service at a time: Groq, then Gemini, then OpenAI.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { aiCalls, api, hang, load, logs, newUser, setAiReply, User } from "./helpers/app.mjs";

const { quizAiLimits } = await load("lib/quiz-ai.js");
const { GEMINI_MODELS } = await load("lib/ai-models.js");
Object.assign(quizAiLimits, { callMs: 300, totalMs: 2000 });

// New keys for each test, because the app remembers which keys are limited or refused
let keys = 0;
beforeEach(() => {
  keys++;
  Object.assign(process.env, {
    GROQ_API_KEY: `gsk_stand_in_key_number_${keys}`,
    GEMINI_API_KEY: `gemini_stand_in_key_number_${keys}`,
    OPENAI_API_KEY: "sk-stand-in-key-for-tests",
  });
  aiCalls.length = 0;
});

const QUESTION = { question: "Capital of France?", answer: "Paris" };
const VERDICT = { isCorrect: true, explanation: "It is." };
const services = () => aiCalls.map((call) => call.split(" ")[0]);
const ask = (token) => api("POST", "inquizzo/ask", { token });
const evaluate = (token, questionId) =>
  api("POST", "inquizzo/evaluate", { token, body: { sessionId: "s", questionId, userAnswer: "paris" } });

test("when the first service works, only it is called", async () => {
  const { token } = await newUser();
  setAiReply(QUESTION);
  const { question, questionId } = await ask(token);
  assert.equal(question, QUESTION.question);
  setAiReply(VERDICT);
  assert.equal((await evaluate(token, questionId)).result.score, 15);
  assert.deepEqual(services(), ["groq", "groq"]);
});

test("after an error, a timeout or an unusable reply, the next service is asked", async () => {
  const { token } = await newUser();
  const down = Object.assign(new Error("Server error"), { status: 500 });
  for (const [failure, groqCalls] of [[down, 2], [hang, 1], ["not JSON", 1], ['{"other": 1}', 1]]) {
    aiCalls.length = 0;
    setAiReply((service) => (service === "groq" ? failure : QUESTION));
    assert.equal((await ask(token)).question, QUESTION.question);
    assert.deepEqual(services(), [...Array(groqCalls).fill("groq"), "gemini"]);
  }

  aiCalls.length = 0;
  process.env.GROQ_API_KEY = "gsk_another_stand_in_key_entirely";
  process.env.GEMINI_API_KEY = "gemini_another_stand_in_key";
  setAiReply((service) => (service === "openai" ? QUESTION : "nonsense"));
  assert.equal((await ask(token)).question, QUESTION.question);
  assert.deepEqual(services(), ["groq", "gemini", "openai"]);
});

test("a service without a key is never called", async () => {
  const { token } = await newUser();
  setAiReply(QUESTION);
  delete process.env.GROQ_API_KEY;
  await ask(token);
  delete process.env.GEMINI_API_KEY;
  await ask(token);
  assert.deepEqual(services(), ["gemini", "openai"]);
});

test("the whole attempt has a time limit", async () => {
  const { token } = await newUser();
  Object.assign(quizAiLimits, { callMs: 5000, totalMs: 400 });
  setAiReply(hang);
  const started = Date.now();
  assert.ok((await ask(token)).question, "a stored question is used");
  Object.assign(quizAiLimits, { callMs: 300, totalMs: 2000 });
  assert.ok(Date.now() - started < 3000);
  assert.deepEqual(services(), ["groq"]);
});

test("when all services fail, the question can be answered again, and is scored once", async () => {
  const user = await newUser();
  setAiReply(QUESTION);
  const { questionId } = await ask(user.token);
  aiCalls.length = 0;
  setAiReply("nonsense");
  assert.equal((await evaluate(user.token, questionId)).status, 500);
  assert.deepEqual(services(), ["groq", "gemini", "openai"]);

  setAiReply(VERDICT);
  assert.equal((await evaluate(user.token, questionId)).status, 200);
  assert.equal((await evaluate(user.token, questionId)).status, 409);
  assert.equal((await User.findById(user.id)).gameStats.totalScore, 15);
});

test("only a refused key or a missing model blocks a Gemini key, not a timeout or a server error", async () => {
  const { token } = await newUser();
  delete process.env.GROQ_API_KEY;
  delete process.env.OPENAI_API_KEY;
  const geminiCalls = async (reply) => {
    aiCalls.length = 0;
    setAiReply(reply);
    await ask(token);
    return aiCalls.map((call) => call.split(" ")[1]);
  };
  const failing = (status, message = "Failed") => Object.assign(new Error(message), { status });
  const [best] = GEMINI_MODELS;

  assert.deepEqual(await geminiCalls(hang), [best]);
  assert.deepEqual(await geminiCalls(failing(500)), GEMINI_MODELS);
  assert.deepEqual(await geminiCalls(failing(500)), GEMINI_MODELS);
  assert.deepEqual(await geminiCalls(failing(403)), GEMINI_MODELS);
  assert.deepEqual(await geminiCalls(QUESTION), []);

  process.env.GEMINI_API_KEY = "gemini_rate_limited_stand_in_key";
  await geminiCalls(failing(429, "Please retry in 54s"));
  assert.match(logs.join("\n"), /rate limited for 54 seconds/);
});
