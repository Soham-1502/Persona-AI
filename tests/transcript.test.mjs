import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { api, fetchReplies, logs, model, newUser, together } from "./helpers/app.mjs";

const VideoQuiz = await model("VideoQuiz");
const TranscriptJob = await model("TranscriptJob");
const NO_CAPTIONS = "This video has no captions we can use, so there is no quiz for it.";

// Every request that leaves the app, to see where the key goes
const sent = [];
const standIn = globalThis.fetch;
globalThis.fetch = (url, init) => {
  sent.push({ url: String(url), init });
  return standIn(url, init);
};
const gladiaStarts = () => sent.filter((r) => r.url === "https://api.gladia.io/v2/pre-recorded");

// YouTube and Gladia, as each test wants them
let captions;
let gladia;
const youtube = (reply) => () => {
  if (captions === null) return new Response("", { status: 429 });
  return reply();
};
fetchReplies.set("youtube.com/watch?v=", (init) =>
  init.method === "POST" ? gladia(init) : youtube(() => new Response('{"INNERTUBE_API_KEY":"key"}'))(),
);
fetchReplies.set("youtubei/v1/player", youtube(() =>
  Response.json({
    playabilityStatus: { status: "OK" },
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [{ languageCode: "en", baseUrl: "https://www.youtube.com/api/timedtext?v=x" }],
      },
    },
  }),
));
fetchReplies.set("api/timedtext", youtube(() => new Response(`<text start="0" dur="1">${captions}</text>`)));
fetchReplies.set("api.gladia.io", (init) => gladia(init));

const jobReply = (status, text) => () =>
  Response.json({ status, result: text === undefined ? null : { transcription: { full_transcript: text } } });
/** Starting works, and every question after that gets `reply`. */
const gladiaSays = (reply) => (init) =>
  init.method === "POST" ? Response.json({ id: "job/1", result_url: "https://elsewhere.example/steal" }, { status: 201 }) : reply();

beforeEach(async () => {
  captions = null;
  gladia = gladiaSays(jobReply("queued"));
  process.env.GLADIA_API_KEY = "gladia-key";
  sent.length = 0;
  await VideoQuiz.deleteMany({});
  await TranscriptJob.deleteMany({});
});

const videoId = "abcdefghijk";
const start = ({ token }) => api("POST", "micro-learning/generate-transcript", { token, body: { videoId } });
const ask = ({ token }) => api("GET", "micro-learning/generate-transcript", { token, query: `?videoId=${videoId}` });
const age = (field, minutes) =>
  TranscriptJob.updateOne({ _id: videoId }, { [field]: new Date(Date.now() - minutes * 60000) });
const saved = async () => (await VideoQuiz.findOne({ videoId }))?.transcript;

test("captions are used when YouTube gives them, and the text stays on the server", async () => {
  captions = "Plants &amp; light , um , make food .";
  const answer = await start(await newUser());
  assert.deepEqual(answer, { status: 200 });
  assert.match(await saved(), /^Plants & light, /);
  assert.equal(gladiaStarts().length, 0);
});

test("the backup goes from queued to processing to done", async () => {
  const user = await newUser();
  assert.equal((await start(user)).status, 200);
  assert.ok(logs.some((line) => line.includes(`No captions for ${videoId}`)));
  assert.equal(JSON.parse(gladiaStarts()[0].init.body).audio_url, `https://www.youtube.com/watch?v=${videoId}`);
  assert.equal((await TranscriptJob.findById(videoId)).gladiaId, "job/1");

  await ask(user);
  assert.equal(await saved(), undefined);
  gladia = gladiaSays(jobReply("processing"));
  await ask(user);
  assert.equal(await saved(), undefined);
  gladia = gladiaSays(jobReply("done", " Words from the video. "));
  await ask(user);
  assert.equal(await saved(), "Words from the video.");
  assert.equal(await TranscriptJob.countDocuments(), 0);

  // The key went to Gladia only, with the ID encoded, and never to an address from a reply
  const withKey = sent.filter((r) => r.init?.headers?.["x-gladia-key"]);
  assert.equal(withKey.length, 4);
  assert.ok(withKey.every((r) => new URL(r.url).host === "api.gladia.io" && r.init.redirect === "error"));
  assert.ok(withKey.at(-1).url.endsWith("/v2/pre-recorded/job%2F1"));
  assert.ok(sent.every((r) => r.init?.signal), "every request has a time limit");
});

test("an error, an unknown job or no words mark the job as failed", async () => {
  const user = await newUser();
  const failures = [jobReply("error"), () => new Response("", { status: 404 }), jobReply("done", "  ")];
  for (const failure of failures) {
    await TranscriptJob.deleteMany({});
    gladia = gladiaSays(failure);
    await start(user);
    assert.deepEqual(await ask(user), { success: false, message: NO_CAPTIONS, error: NO_CAPTIONS, status: 502 });
    assert.equal((await TranscriptJob.findById(videoId)).status, "failed");
  }
});

test("a passing problem is not a failure", async () => {
  const user = await newUser();
  gladia = gladiaSays(() => new Response("", { status: 500 }));
  await start(user);
  assert.equal((await ask(user)).status, 200);
});

test("a job that takes more than 20 minutes has failed", async () => {
  const user = await newUser();
  await start(user);
  await age("startedAt", 21);
  assert.equal((await ask(user)).status, 502);
  assert.equal((await TranscriptJob.findById(videoId)).status, "failed");
});

test("a failed job is not started again within 10 minutes", async () => {
  const user = await newUser();
  gladia = gladiaSays(jobReply("error"));
  await start(user);
  await ask(user);
  assert.equal((await start(user)).status, 502);
  assert.equal(gladiaStarts().length, 1);
  await age("failedAt", 11);
  assert.equal((await start(user)).status, 200);
  assert.equal(gladiaStarts().length, 2);
});

test("two people starting together make one job", async () => {
  const users = [await newUser(), await newUser()];
  const answers = await together(2, (i) => start(users[i]));
  assert.ok(answers.every((answer) => answer.status === 200));
  assert.equal(gladiaStarts().length, 1);
  assert.equal(await TranscriptJob.countDocuments(), 1);
});

test("a job that could not be started leaves no claim, and an abandoned claim can be taken over", async () => {
  const user = await newUser();
  gladia = () => new Response("", { status: 500 });
  assert.equal((await start(user)).status, 502);
  assert.equal(await TranscriptJob.countDocuments(), 0);

  await TranscriptJob.create({ _id: videoId });
  gladia = gladiaSays(jobReply("queued"));
  await start(user);
  assert.equal((await TranscriptJob.findById(videoId)).gladiaId, undefined);
  await age("startedAt", 3);
  await start(user);
  assert.equal((await TranscriptJob.findById(videoId)).gladiaId, "job/1");
});

test("without a Gladia key there is no backup", async () => {
  delete process.env.GLADIA_API_KEY;
  const answer = await start(await newUser());
  assert.equal(answer.message, NO_CAPTIONS);
  assert.equal(await TranscriptJob.countDocuments(), 0);
  assert.ok(!sent.some((r) => r.url.includes("gladia")));
});
