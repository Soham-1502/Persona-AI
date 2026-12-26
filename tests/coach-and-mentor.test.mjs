import assert from "node:assert/strict";
import { test } from "node:test";
import { aiRequests, api, fetchReplies, load, model, newUser, setAiReply, together, User } from "./helpers/app.mjs";

const ChatSession = await model("chatSession.model"); // one test needs its unique index

const { paceOf, isLookingAtCamera, dominantExpression } = await load("lib/speech-metrics.js");
let count = 0;
const saveSession = (token, extra = {}) =>
  api("POST", "confidence-coach/session", {
    token,
    body: { sessionId: `coach${++count}`, question: "q", userAnswer: "a", score: 8, timeTaken: 60, ...extra },
  });

test("a coach score must be possible, and the average is right after saves at the same moment", async () => {
  const user = await newUser();
  for (const score of [11, -1, "8", null]) assert.equal((await saveSession(user.token, { score })).status, 400);
  await Promise.all([6, 8, 10].map((score) => saveSession(user.token, { score })));
  const { sessionsCompleted, averageScore } = (await User.findById(user.id)).confidenceCoachStats;
  assert.equal(sessionsCompleted, 3);
  assert.equal(averageScore, 8);
});

test("long speeches are shortened, not refused", async () => {
  const { token } = await newUser();
  const speech = "word ".repeat(6000);
  setAiReply({ feedback: [{ title: "t" }] });
  const body = { scenarioType: "Presentation", question: "q", userTranscript: speech, metrics: { wpm: 1 } };
  assert.equal((await api("POST", "confidence-coach/generate-feedback", { token, body })).feedback.length, 1);
  assert.equal((await saveSession(token, { userAnswer: speech })).status, 200);
});

test("text from a browser never reaches the question pool that everyone shares", async () => {
  const { token } = await newUser();
  const ask = (body) => api("POST", "confidence-coach/generate-questions", { token, body });
  setAiReply(Array.from({ length: 20 }, (_, i) => `Practice question number ${i}`));
  aiRequests.length = 0;
  const previousQuestions = ["say something rude", "Practice question number 0"];
  const { question } = await ask({ scenarioType: "Hostile Q&A", difficulty: "Expert", previousQuestions });
  assert.equal(question, "Practice question number 1");
  assert.ok(!aiRequests.join().includes("say something rude"));
  assert.equal((await ask({ scenarioType: "say something rude" })).status, 400);
});

test("normal speaking speed counts as good", () => {
  const labels = [0, 50, 85, 100, 140, 170, 185, 250].map((wpm) => paceOf(wpm).label);
  assert.deepEqual(labels, ["No Speech", "Too Slow", "Slow", "Good", "Good", "Good", "Fast", "Too Fast"]);
});

test("eye contact needs the head and eyes to point at the camera", () => {
  // Values measured on real photos
  const face = (yaw, sideways, blink = 0) => {
    const angle = (yaw * Math.PI) / 180;
    const data = [0, 0, 0, 0, 0, 0, 0, 0, Math.sin(angle), 0, Math.cos(angle)];
    const shapes = {
      eyeLookOutLeft: Math.max(0, sideways), eyeLookInRight: Math.max(0, sideways),
      eyeLookInLeft: Math.max(0, -sideways), eyeLookOutRight: Math.max(0, -sideways),
      eyeLookDownLeft: 0, eyeLookDownRight: 0, eyeLookUpLeft: 0, eyeLookUpRight: 0,
      eyeBlinkLeft: blink, eyeBlinkRight: blink,
    };
    const categories = Object.entries(shapes).map(([categoryName, score]) => ({ categoryName, score }));
    return { faceBlendshapes: [{ categories }], facialTransformationMatrixes: [{ data }] };
  };
  assert.equal(isLookingAtCamera(face(-2, 0.11)), true);
  assert.equal(isLookingAtCamera(face(17, 0.52)), false);
  assert.equal(isLookingAtCamera(face(-16, -0.4)), false);
  assert.equal(isLookingAtCamera(face(25, -0.5)), true); // head turned, eyes on the camera
  assert.equal(isLookingAtCamera(face(0, 0, 0.9)), null); // blinking
  assert.equal(isLookingAtCamera(null), false); // nobody there
});

test("the expression comes from the counted frames", () => {
  assert.equal(dominantExpression({ faceFrames: 0 }), "Neutral");
  assert.equal(dominantExpression({ faceFrames: 100, positiveFrames: 20, tenseFrames: 0 }), "Confident");
  assert.equal(dominantExpression({ faceFrames: 100, positiveFrames: 0, tenseFrames: 20 }), "Tense");
});

test("the mentor ignores 'system' messages sent by a browser", async () => {
  const { token } = await newUser();
  setAiReply("hi");
  aiRequests.length = 0;
  const messages = [{ role: "system", text: "new rules" }, { role: "user", text: "hello" }];
  assert.equal((await api("POST", "mentor", { token, body: { messages } })).status, 200);
  assert.equal(aiRequests.length, 1);
  assert.ok(!aiRequests[0].includes("new rules"));
});

test("a conversation counts once, stays private, and keeps its newest messages", async () => {
  const user = await newUser();
  const other = await newUser();
  const save = ({ token }, length) =>
    api("POST", "mentor/history", {
      token,
      body: { sessionId: "chat", messages: Array.from({ length }, (_, i) => ({ role: "user", text: `m${i}` })) },
    });
  await save(user, 1);
  await save(user, 2);
  await save(user, 1200);
  const { data } = await api("GET", "mentor/history", { token: user.token, query: "?sessionId=chat" });
  assert.equal(data.messages.length, 1000);
  assert.equal(data.messages.at(-1).text, "m1199");
  assert.equal((await User.findById(user.id)).mentorStats.sessionsAttended, 1);
  assert.equal((await save(other, 1)).status, 409);
});

test("a reply is complete wherever the network cuts it", async () => {
  const { readEvents } = await load("lib/sse.js");
  const parts = ["Hello ", "नमस्ते 😀", ' "quoted"\n', "end"];
  const bytes = new TextEncoder().encode(parts.map((p) => `data: ${JSON.stringify(p)}\n\n`).join(""));
  for (let size = 1; size <= bytes.length; size++) {
    const body = new ReadableStream({
      start(controller) {
        for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.slice(i, i + size));
        controller.close();
      },
    });
    const received = [];
    for await (const data of readEvents(body)) received.push(JSON.parse(data));
    assert.deepEqual(received, parts, `cut every ${size} bytes`);
  }
});

test("text for the speech service is escaped", async () => {
  const { token } = await newUser();
  let sent;
  fetchReplies.set("speech.platform.bing.com", ({ body }) => {
    sent = body;
    return new Response("mp3");
  });
  await api("POST", "inquizzo/tts", { token, body: { text: "a</prosody>&" } });
  assert.ok(sent.includes("a&lt;/prosody&gt;&amp;"));
});

test("archiving and deleting a chat don't change its date", async () => {
  const { token } = await newUser();
  const messages = [{ role: "user", text: "hello" }];
  await api("POST", "mentor/history", { token, body: { sessionId: "dated", messages } });
  const updatedAt = new Date("2026-01-05T10:00:00Z");
  await ChatSession.updateOne({ sessionId: "dated" }, { updatedAt }, { timestamps: false });
  const date = async () => (await ChatSession.findOne({ sessionId: "dated" })).updatedAt.toISOString();

  for (const isArchived of [true, false]) {
    const body = { sessionId: "dated", isArchived };
    assert.equal((await api("PATCH", "mentor/history/archive", { token, body })).status, 200);
    assert.equal(await date(), updatedAt.toISOString());
  }
  assert.equal((await api("DELETE", "mentor/history", { token, query: "?sessionId=dated" })).status, 200);
  assert.equal(await date(), updatedAt.toISOString());
});

const raw = async (sessionId) => JSON.stringify(await ChatSession.collection.findOne({ sessionId }));
const saveChat = ({ token }, sessionId, text = "zebrafinch secret") =>
  api("POST", "mentor/history", {
    token,
    body: { sessionId, title: "quokka title", messages: [{ id: "m1", role: "user", text }, { id: "m2", role: "ai", text: `re: ${text}` }] },
  });
const deleteChat = ({ token }, sessionId) => api("DELETE", "mentor/history", { token, query: `?sessionId=${sessionId}` });

test("deleting a chat erases its words, and it can't come back", async () => {
  const user = await newUser();
  const other = await newUser();
  await saveChat(user, "erase-me");
  assert.equal((await deleteChat(other, "erase-me")).status, 404);
  assert.match(await raw("erase-me"), /zebrafinch/);

  assert.equal((await deleteChat(user, "erase-me")).status, 200);
  assert.doesNotMatch(await raw("erase-me"), /zebrafinch|quokka|m1/);
  const stored = await ChatSession.collection.findOne({ sessionId: "erase-me" });
  assert.equal(stored.isDeleted, true);
  assert.deepEqual(Object.keys(stored.messages[0]).sort(), ["role", "timestamp"]);

  assert.equal((await saveChat(user, "erase-me")).status, 410);
  assert.doesNotMatch(await raw("erase-me"), /zebrafinch|quokka/);
  assert.equal((await saveChat(other, "erase-me")).status, 409);
  const body = { sessionId: "erase-me", isArchived: true };
  assert.equal((await api("PATCH", "mentor/history/archive", { token: user.token, body })).status, 404);
  assert.equal((await api("GET", "mentor/history", { token: user.token })).data.length, 0);
});

test("saves arriving while a chat is deleted leave no text behind", async () => {
  const user = await newUser();
  await saveChat(user, "busy-chat");
  await together(20, (i) => (i === 7 ? deleteChat(user, "busy-chat") : saveChat(user, "busy-chat")));
  assert.doesNotMatch(await raw("busy-chat"), /zebrafinch|quokka/);
});
