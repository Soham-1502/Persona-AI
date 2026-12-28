// The questions of a video quiz: one mistake by the AI must not ruin them all
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { aiCalls, api, load, model, newUser, setAiReply } from "./helpers/app.mjs";

const VideoQuiz = await model("VideoQuiz");
const { readMcqs } = await load("lib/mcqs.js");
const videoId = "abcdefghijk";
const question = (i, more) => ({ question: `Question ${i}?`, options: ["One", "Two", "Three", "Four"], answer: "Two", ...more });
const many = (count) => Array.from({ length: count }, (_, i) => question(i));
const reply = (mcqs) => JSON.stringify({ mcqs });

let keys = 0;
beforeEach(async () => {
  keys++;
  Object.assign(process.env, {
    GROQ_API_KEY: `gsk_stand_in_key_number_${keys}`,
    GEMINI_API_KEY: `gemini_stand_in_key_number_${keys}`,
  });
  aiCalls.length = 0;
  await VideoQuiz.deleteMany({});
  await VideoQuiz.create({ videoId, transcript: "A long sentence about learning things well. ".repeat(20) });
});

const make = async () => api("POST", "micro-learning/mcq", { token: (await newUser()).token, body: { videoId } });
const stored = async () => (await VideoQuiz.findOne({ videoId }).lean()).mcqs;

test("bad questions are dropped, and 5 to 8 are kept", () => {
  const bad = [question(8, { answer: "Five" }), question(9, { options: ["One", "Two"] })];
  assert.equal(readMcqs(reply([...many(6), ...bad])).length, 6);
  assert.equal(readMcqs(reply(many(11))).length, 8);
  assert.throws(() => readMcqs(reply([...many(4), ...bad])));
  assert.throws(() => readMcqs("not JSON"));
});

test("an answer may be a letter or have other spaces", () => {
  const list = [
    question(0, { answer: "b" }),
    question(1, { answer: "C)" }),
    question(2, { answer: "  Two " }),
    question(3, { options: ["Big  dog", "Cat", "Cow", "Pig"], answer: "Big dog" }),
    question(4),
  ];
  assert.deepEqual(readMcqs("```json\n" + reply(list) + "\n```").map((q) => q.answer), ["Two", "Three", "Two", "Big dog", "Two"]);
});

test("when Groq is down, Gemini writes the questions", async () => {
  setAiReply((service) => (service === "groq" ? null : reply(many(6))));
  assert.equal((await make()).status, 200);
  assert.equal((await stored()).length, 6);
  assert.ok(aiCalls.at(-1).startsWith("gemini"));
});

test("too few good questions are tried once more", async () => {
  let asked = 0;
  delete process.env.GEMINI_API_KEY;
  const openai = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  setAiReply(() => (++asked === 1 ? "{ broken" : reply(many(5))));
  assert.equal((await make()).status, 200);
  assert.equal(asked, 2);
  assert.equal((await stored()).length, 5);
  process.env.OPENAI_API_KEY = openai;
});

test("if no service manages it, the user is asked to try again", async () => {
  setAiReply(reply(many(2)));
  const answer = await make();
  assert.equal(answer.status, 503);
  assert.match(answer.message, /Please try again/);
  assert.equal((await stored()).length, 0);
});
