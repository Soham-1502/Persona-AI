import assert from "node:assert/strict";
import { test } from "node:test";
import { aiRequests, api, fetchReplies, load, model, newUser, setAiReply, together, User } from "./helpers/app.mjs";

const UserAttempt = await model("UserAttempt");
await model("VideoNote"); // the notes test needs its unique index
const VideoQuiz = await model("VideoQuiz");
const videoId = "abcdefghijk";
const mcqs = Array.from({ length: 8 }, (_, i) => ({
  question: `Question ${i}`,
  options: ["A", "B", "C", "D"],
  answer: "B",
  explanation: `Because ${i}`,
}));
await VideoQuiz.create({ videoId, transcript: "A long sentence about learning things well. ".repeat(20) });

const submit = (token, sessionId, answers) =>
  api("POST", "micro-learning/attempt", { token, body: { videoId, sessionId, answers, score: 999 } });
const statsOf = async (user) => (await User.findById(user.id)).microLearningStats;

test("the quiz comes from the server's transcript, and the answers stay hidden", async () => {
  const { token } = await newUser();
  setAiReply({ mcqs });
  const body = { videoId, segments: ["text from the browser"] };
  assert.equal((await api("POST", "micro-learning/mcq", { token, body })).status, 200);
  assert.ok(!aiRequests.join().includes("text from the browser"));

  const quiz = await api("GET", "micro-learning/mcq", { token, query: `?videoId=${videoId}` });
  assert.equal(quiz.mcqs.length, 8);
  assert.deepEqual(Object.keys(quiz.mcqs[0]), ["question", "options"]);
});

test("the server grades a quiz and saves it once, even when it is sent three times", async () => {
  const user = await newUser();
  const answers = await together(3, () => submit(user.token, "one", { 0: "B", 1: "B", 2: "A", 3: { $ne: 1 } }));
  assert.ok(answers.every((a) => a.correctCount === 2 && a.results[2].answer === "B"));
  assert.equal(await UserAttempt.countDocuments({ userId: user.id }), 8);
  assert.equal((await statsOf(user)).totalXP, 22);
  assert.equal(answers.reduce((sum, a) => sum + a.xpEarned, 0), 22);
});

test("a video gives XP and a completed lesson only once", async () => {
  const user = await newUser();
  for (const sessionId of ["a", "b", "c"]) await submit(user.token, sessionId, { 0: "B" });
  const stats = await statsOf(user);
  assert.equal(stats.totalXP, 10);
  assert.equal(stats.lessonsCompleted, 1);
});

test("a result that could not be saved can be sent again", async () => {
  const user = await newUser();
  const { insertMany } = UserAttempt;
  UserAttempt.insertMany = async () => {
    throw new Error("connection lost");
  };
  assert.equal((await submit(user.token, "one", { 0: "B" })).status, 500);
  UserAttempt.insertMany = insertMany;
  assert.equal((await submit(user.token, "one", { 0: "B" })).status, 200);
  assert.equal(await UserAttempt.countDocuments({ userId: user.id }), 8);
});

test("the speaking round uses the server's transcript and keeps the score within 0 to 100", async () => {
  const user = await newUser();
  setAiReply({ accuracy: 250 });
  const body = { videoId, sessionId: "one", transcript: "text from the browser", userExplanation: "I explain it" };
  const answer = await api("POST", "micro-learning/analyze-explanation", { token: user.token, body });
  assert.equal(answer.analysis.accuracy, 100);
  assert.equal(answer.xpEarned, 100);
  assert.ok(!aiRequests.join().includes("text from the browser"));
});

test("video details never include the YouTube key", async () => {
  const { token } = await newUser();
  fetchReplies.set("youtube/v3/videos", () => Response.json({ items: [{ snippet: { title: "T", description: "D" } }] }));
  const details = (id) => api("GET", "micro-learning/video-details", { token, query: `?videoId=${id}` });
  assert.deepEqual(await details(videoId), { title: "T", description: "D", status: 200 });
  assert.equal((await details("x%26key=1")).status, 400);
});

test("notes are private, saved once and can be changed", async () => {
  const user = await newUser();
  const other = await newUser();
  const list = async ({ token }) => (await api("GET", "micro-learning/notes", { token, query: `?videoId=${videoId}` })).notes;
  const body = { videoId, clientId: "17", seconds: 65.5, text: "hello" };
  await together(5, () => api("POST", "micro-learning/notes", { token: user.token, body }));
  const [note, ...more] = await list(user);
  assert.equal(note.seconds, 65.5);
  assert.equal(more.length, 0);
  assert.equal((await list(other)).length, 0);

  const change = (who, method, text) =>
    api(method, "micro-learning/notes/[id]", { token: who.token, params: { id: String(note.id) }, body: { text } });
  assert.equal((await change(other, "PATCH", "hacked")).status, 404);
  await change(other, "DELETE");
  await change(user, "PATCH", "changed");
  assert.equal((await list(user))[0].text, "changed");
  await change(user, "DELETE");
  assert.equal((await list(user)).length, 0);
});

test("a recording over 4 MB is refused", async () => {
  const { token } = await newUser();
  const send = async (bytes) => {
    const body = new FormData();
    body.append("file", new File([new Uint8Array(bytes)], "recording.webm", { type: "audio/webm" }));
    const request = new Request("http://test/api/micro-learning/whisper", {
      method: "POST",
      headers: { cookie: `persona_session=${token}` },
      body,
    });
    const { POST } = await load("app/api/micro-learning/whisper/route.js");
    return (await POST(request)).status;
  };
  setAiReply("some words");
  assert.equal(await send(4 * 1024 * 1024), 200);
  assert.equal(await send(4 * 1024 * 1024 + 1), 413);
});
