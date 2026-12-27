import assert from "node:assert/strict";
import { test } from "node:test";
import { api, load, model, newUser, setAiReply } from "./helpers/app.mjs";

await model("ActiveQuizSession");
const { createTranscript } = await load("lib/speech-transcript.js");
const { isSkipRequest } = await load("lib/skip-phrases.js");
const { conversationOf } = await load("lib/mentor-chat.js");

const heard = (transcript, isFinal = true, confidence = 0.9) => ({ 0: { transcript, confidence }, length: 1, isFinal });

test("a speech keeps its beginning when the browser restarts the recognition", () => {
  const speech = createTranscript();
  speech.update([heard("first part"), heard(" and more", false)]);
  assert.equal(speech.text, "first part");
  assert.equal(speech.interim, " and more");
  speech.endRun();
  speech.endRun(); // a run without words changes nothing
  assert.equal(speech.text, "first part and more");
  assert.equal(speech.interim, "");

  speech.update([heard("second", false)]);
  assert.equal(speech.text, "first part and more");
  speech.update([heard("second part"), heard("x", true, 0.01)]);
  speech.update([heard("second part"), heard("third part")]); // each event holds the whole run
  assert.equal(speech.text, "first part and more second part third part");
  speech.reset();
  assert.equal(speech.text, "");
});

test("only a request to skip counts as a skip", () => {
  for (const skip of [
    "skip", "Pass.", "I don't know", "I don’t know the answer", "um, no idea", "not sure", "I'm not sure about this",
    "skip this question please", "I'll pass", "sorry, I do not know", "let's skip it", "i really don't know",
  ]) assert.equal(isSkipRequest(skip), true, skip);
  for (const answer of [
    "a compass", "password", "the Khyber Pass", "a boarding pass", "Saturn, surpassing Jupiter", "skipping rope",
    "I'm not sure but maybe Paris", "I don't know, Einstein", "passive voice", "bypass surgery", "",
  ]) assert.equal(isSkipRequest(answer), false, answer);
});

test("no answer in the question bank is taken for a skip", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const level of ["easy", "medium", "hard"]) {
    const bank = JSON.parse(await readFile(new URL(`../lib/question-bank/${level}.json`, import.meta.url)));
    for (const { answer } of bank) assert.equal(isSkipRequest(answer), false, answer);
  }
});

test("a quiz and a video lesson keep their own saved place", async () => {
  const { token } = await newUser();
  const quiz = (method, body) => api(method, "inquizzo/active-session", { token, body });
  const lesson = (method, body) => api(method, "micro-learning/active-session", { token, body });
  const videoId = "abcdefghijk";

  await quiz("POST", { sessionId: "q", gameType: "voice", questionsAnswered: 4, config: { topic: "Random Quiz" } });
  await lesson("POST", { sessionId: "l", gameType: "mcq", title: "Video", quizState: { stage: "quiz", videoId, selectedAnswers: { 0: "a" } } });
  await quiz("POST", { sessionId: "q", gameType: "voice", questionsAnswered: 5 });
  assert.equal((await quiz("GET")).session.questionsAnswered, 5);
  assert.deepEqual((await lesson("GET")).session.quizState.selectedAnswers, { 0: "a" });

  // The dashboard can continue both
  const { moduleProgress } = await api("GET", "dashboard/live-data", { token });
  assert.equal(moduleProgress.activeSession.sessionId, "q");
  assert.equal(moduleProgress.activeSession.progress, 5);
  assert.equal(moduleProgress.activeSession.isRandom, true);
  assert.equal(moduleProgress.activeLesson.sessionId, "l");
  assert.equal(moduleProgress.activeLesson.stage, "quiz");
  assert.equal(moduleProgress.activeLesson.videoId, videoId);

  // Finishing one leaves the other
  await lesson("DELETE");
  assert.equal((await lesson("GET")).session, null);
  assert.equal((await quiz("GET")).session.sessionId, "q");
  await lesson("POST", { sessionId: "l2", gameType: "mcq", quizState: { stage: "video", videoId } });
  await quiz("DELETE");
  assert.equal((await quiz("GET")).session, null);
  assert.equal((await lesson("GET")).session.sessionId, "l2");
});

test("error notes are not part of a mentor conversation", () => {
  const user = { role: "user", text: "hello" };
  const messages = [
    user,
    { role: "ai", text: "⚠️ Can't reach the server", failed: true },
    { role: "ai", text: "⚠️ Server error: 500" }, // saved by an older version
    { role: "ai", text: "" },
    { role: "user", text: "⚠️ is a warning sign" },
  ];
  assert.deepEqual(conversationOf(messages), [user, messages[4]]);
});

test("a coach session keeps its feedback, and only its owner can change it", async () => {
  const { token } = await newUser();
  const stranger = await newUser();
  const sessionId = "coach-feedback";
  const call = (path, body, as = token) => api("POST", `confidence-coach/${path}`, { token: as, body });
  const read = async () => (await api("GET", "confidence-coach/session", { token, query: `?sessionId=${sessionId}` })).session;
  const base = { sessionId, scenarioType: "Presentation", question: "q", userTranscript: "a", metrics: { wpm: 1 } };

  await call("session", { sessionId, question: "q", userAnswer: "a", score: 8, timeTaken: 60 });
  setAiReply({ feedback: [{ title: "SLOW DOWN", description: "d", iconType: "mic", category: "communication", searchQuery: "s" }] });
  assert.equal((await call("generate-feedback", base)).status, 200);
  setAiReply({ idealAnswer: "ideal", annotation: "note" });
  assert.equal((await call("ideal-answer", base)).idealAnswer, "ideal");

  setAiReply({ feedback: [{ title: "NOT YOURS" }] });
  await call("generate-feedback", base, stranger.token);

  const saved = await read();
  assert.equal(saved.aiFeedback.length, 1);
  assert.equal(saved.aiFeedback[0].title, "SLOW DOWN");
  assert.equal(saved.aiFeedback[0].category, "communication");
  assert.deepEqual(saved.idealAnswer, { idealAnswer: "ideal", annotation: "note" });

  // Asking for new feedback replaces the old. A bad AI reply does not.
  setAiReply({ feedback: [{ title: "NEW" }] });
  await call("generate-feedback", base);
  setAiReply({ feedback: "none" });
  assert.deepEqual((await call("generate-feedback", base)).feedback, []);
  assert.equal((await read()).aiFeedback[0].title, "NEW");
});
