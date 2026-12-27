import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { aiCalls, aiRequests, api, load, newUser, setAiReply } from "./helpers/app.mjs";

const { GROQ_MODELS } = await load("lib/ai-models.js");
const [best, second] = GROQ_MODELS;
const gone = () => Object.assign(new Error("The model has been decommissioned"), { status: 404 });
beforeEach(() => (aiCalls.length = aiRequests.length = 0));

const idealAnswer = async () => {
  const { token } = await newUser();
  const body = { question: "Why us?", scenarioType: "Job Interview" };
  return api("POST", "confidence-coach/ideal-answer", { token, body });
};

test("a model that is gone gives way to the next one", async () => {
  setAiReply((service, model) => (model === best ? gone() : { idealAnswer: "Because.", annotation: "Short." }));
  assert.equal((await idealAnswer()).idealAnswer, "Because.");
  assert.deepEqual(aiCalls, [`groq ${best}`, `groq ${second}`]);

  aiCalls.length = 0;
  setAiReply((service, model) => (model === best ? gone() : "Hello"));
  const { token } = await newUser();
  const reply = await api("POST", "mentor", { token, body: { messages: [{ role: "user", text: "Hi" }] } });
  assert.equal(reply.status, 200);
  assert.deepEqual(aiCalls, [`groq ${best}`, `groq ${second}`]);
});

test("the thinking of the new Groq models is kept short and never sent back", async () => {
  setAiReply({ idealAnswer: "Because.", annotation: "Short." });
  await idealAnswer();
  const request = JSON.parse(aiRequests[0]);
  assert.equal(request.reasoning_effort, "low");
  assert.equal(request.include_reasoning, false);
});
