import assert from "node:assert/strict";
import { test } from "node:test";
import { api, load, newUser } from "./helpers/app.mjs";

const { quizState, restoreQuiz } = await load("lib/quiz-session.js");

const questions = [1, 2, 3].map((n) => ({ question: `Q${n}`, options: ["A", "B", "C", "D"] }));
const state = { answers: { 0: "B" }, skipped: new Set([1]), currentIndex: 1, maxReached: 2, videoId: "abcdefghijk", playlistId: "PL1" };

test("how far a quiz was read survives saving it and reading it back", async () => {
  const user = await newUser();
  const saved = await api("POST", "micro-learning/active-session", {
    token: user.token,
    body: { sessionId: "q1", gameType: "mcq", questions, quizState: quizState(state) },
  });
  assert.equal(saved.status, 200);
  const { session } = await api("GET", "micro-learning/active-session", { token: user.token });
  const restored = restoreQuiz(session, state.videoId);
  assert.equal(restored.maxReached, 2);
  assert.equal(restored.currentIndex, 1);
  assert.deepEqual(restored.answers, state.answers);
  assert.deepEqual([...restored.skipped], [1]);
  assert.equal(restored.sessionId, "q1");
  assert.equal(restored.playlistId, "PL1");
  assert.equal(restored.questions.length, 3);
});

test("a saved quiz belongs to its video, and never closes the question it is on", () => {
  const session = { sessionId: "s", questions, quizState: { videoId: "one", currentIndex: 2 } };
  assert.equal(restoreQuiz(session, "another"), null);
  assert.equal(restoreQuiz(session, "one").maxReached, 2);
  assert.equal(restoreQuiz(session, null).videoId, "one");
  assert.equal(restoreQuiz({ ...session, questions: [] }, "one"), null);
  assert.equal(restoreQuiz(null, "one"), null);
});
