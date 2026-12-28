// The words of a video: YouTube's captions, then Gemini, then Gladia. All three are stand-ins here.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { api, fetchReplies, load, logs, model, newUser, settle, together } from "./helpers/app.mjs";

const VideoQuiz = await model("VideoQuiz");
const TranscriptJob = await model("TranscriptJob");
const ErrorReport = await model("ErrorReport");
const { videoSampling } = await load("lib/gemini-video.js");
const SILENT = "There's no quiz for this video, because it has too little speech.";
const BROKEN = "We couldn't prepare the quiz right now. Please try again in a few minutes.";
const NOTES = "The speaker explains how plants turn light into food, step by step. ".repeat(5);

// YouTube, Gemini and Gladia, as each test wants them
let captions;
let gladia;
let gemini; // (body, model) => Response
let video; // what the YouTube Data API says
const sent = []; // every request that leaves the app, to see where the keys go
const standIn = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const address = String(url?.url ?? url);
  sent.push({ url: address, init });
  if (address.includes("generativelanguage.googleapis.com")) {
    return gemini(JSON.parse(init.body), address.match(/models\/([^:]+):/)[1]);
  }
  return standIn(url, init);
};
const gladiaStarts = () => sent.filter((r) => r.url === "https://api.gladia.io/v2/pre-recorded");
const geminiCalls = () => sent.filter((r) => r.url.includes("generativelanguage"));

const youtube = (reply) => () => (captions === null ? new Response("", { status: 429 }) : reply());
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
fetchReplies.set("youtube/v3/videos", () => video());

const lasting = (duration) => () => Response.json({ items: [{ contentDetails: { duration } }] });
const answers = (text, finishReason = "STOP") => () =>
  Response.json({ candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason }] });
const refuses = (status, message = "no") => () => Response.json({ error: { message } }, { status });
const jobReply = (status, text) => () =>
  Response.json({ status, result: text === undefined ? null : { transcription: { full_transcript: text } } });
/** Starting works, and every question after that gets `reply`. */
const gladiaSays = (reply) => (init) =>
  init.method === "POST" ? Response.json({ id: "job/1", result_url: "https://elsewhere.example/steal" }, { status: 201 }) : reply();

let keys = 0;
let geminiKey;
beforeEach(async () => {
  await settle();
  captions = null;
  video = lasting("PT10M");
  gemini = refuses(500);
  gladia = gladiaSays(jobReply("queued"));
  geminiKey = `gemini-stand-in-key-number-${++keys}`; // new each time: the app remembers limited keys
  process.env.GEMINI_API_KEY = geminiKey;
  process.env.GLADIA_API_KEY = "gladia-secret-key";
  sent.length = 0;
  logs.length = 0;
  await VideoQuiz.deleteMany({});
  await TranscriptJob.deleteMany({});
  await ErrorReport.deleteMany({});
});

const videoId = "abcdefghijk";
const post = ({ token }) => api("POST", "micro-learning/generate-transcript", { token, body: { videoId } });
/** Starts, and waits for what goes on after the answer. */
const start = async (user) => {
  const answer = await post(user);
  await settle();
  return answer;
};
const ask = ({ token }) => api("GET", "micro-learning/generate-transcript", { token, query: `?videoId=${videoId}` });
const age = (field, minutes) =>
  TranscriptJob.updateOne({ _id: videoId }, { [field]: new Date(Date.now() - minutes * 60000) });
const saved = async () => (await VideoQuiz.findOne({ videoId }))?.transcript;
const job = () => TranscriptJob.findById(videoId).lean();
const noKeyShown = async (...replies) => {
  const all = [...logs, JSON.stringify(replies), JSON.stringify(await job()), JSON.stringify(await ErrorReport.find().lean())].join("\n");
  for (const key of [geminiKey, "gladia-secret-key", "youtube-key"]) assert.ok(!all.includes(key), `${key} is shown`);
};

test("captions are used when YouTube gives them, and the text stays on the server", async () => {
  captions = "Plants &amp; light , um , make food .";
  assert.deepEqual(await start(await newUser()), { status: 200 });
  assert.match(await saved(), /^Plants & light, /);
  assert.equal(geminiCalls().length + gladiaStarts().length, 0);
});

test("without captions Gemini watches the video, after the request is answered", async () => {
  let request;
  gemini = (body, name) => {
    request = { body, name };
    return answers(NOTES)();
  };
  const user = await newUser();
  assert.equal((await start(user)).status, 200);
  assert.equal(await saved(), NOTES.trim());
  assert.equal(await job(), null);
  const [part] = request.body.contents[0].parts;
  assert.equal(part.fileData.fileUri, `https://www.youtube.com/watch?v=${videoId}`);
  assert.deepEqual(part.videoMetadata, { fps: 1 });
  assert.equal(request.body.generationConfig.mediaResolution, "MEDIA_RESOLUTION_LOW");
  assert.equal(request.name, "gemini-3.1-flash-lite");
  assert.equal(gladiaStarts().length, 0);
});

test("when Gemini is busy, Gladia goes from queued to processing to done", async () => {
  gemini = refuses(429, "quota");
  const user = await newUser();
  await start(user);
  assert.ok(logs.some((line) => line.includes(`No captions for ${videoId}`)));
  assert.equal(JSON.parse(gladiaStarts()[0].init.body).audio_url, `https://www.youtube.com/watch?v=${videoId}`);
  assert.equal((await job()).gladiaId, "job/1");

  await ask(user);
  gladia = gladiaSays(jobReply("processing"));
  await ask(user);
  assert.equal(await saved(), undefined);
  gladia = gladiaSays(jobReply("done", " Words from the video. "));
  await ask(user);
  assert.equal(await saved(), "Words from the video.");
  assert.equal(await job(), null);

  // The Gladia key went to Gladia only, with the ID encoded, and never to an address from a reply
  const withKey = sent.filter((r) => r.init?.headers?.["x-gladia-key"]);
  assert.equal(withKey.length, 4);
  assert.ok(withKey.every((r) => new URL(r.url).host === "api.gladia.io" && r.init.redirect === "error"));
  assert.ok(withKey.at(-1).url.endsWith("/v2/pre-recorded/job%2F1"));
  assert.ok(sent.every((r) => r.init?.signal), "every request has a time limit");
});

test("when every way fails, the user is told to try again and the owner why", async () => {
  gemini = refuses(503, "overloaded");
  gladia = () => Response.json({ message: "bad address, key gladia-secret-key" }, { status: 422 });
  const user = await newUser();
  await start(user);
  const answer = await ask(user);
  assert.equal(answer.status, 503);
  assert.equal(answer.message, BROKEN);
  const { reasons } = await job();
  assert.match(reasons.captions, /./);
  assert.match(reasons.gemini, /503/);
  assert.match(reasons.gladia, /Gladia answered 422: bad address, key \[key\]/);
  const [report] = await ErrorReport.find().lean();
  assert.match(report.text, /captions: .*gemini: .*gladia: /);
  await noKeyShown(answer);
});

test("a missing key skips its way", async () => {
  const user = await newUser();
  delete process.env.GEMINI_API_KEY;
  await start(user);
  assert.equal(geminiCalls().length, 0);
  assert.equal((await job()).gladiaId, "job/1");

  await TranscriptJob.deleteMany({});
  process.env.GEMINI_API_KEY = geminiKey;
  delete process.env.GLADIA_API_KEY;
  await start(user);
  assert.equal((await ask(user)).status, 503);
  assert.equal((await job()).reasons.gladia, "no key");

  await TranscriptJob.deleteMany({});
  await ErrorReport.deleteMany({});
  delete process.env.GEMINI_API_KEY;
  await start(user);
  assert.equal((await ask(user)).status, 503);
  assert.equal(await ErrorReport.countDocuments(), 1);
});

test("nobody speaking, a private video and a very short one have no quiz, and cost nothing more", async () => {
  const cases = [
    () => (gemini = answers("NO_SPEECH")),
    () => (video = () => Response.json({ items: [] })),
    () => (video = lasting("PT12S")),
  ];
  const user = await newUser();
  for (const arrange of cases) {
    await TranscriptJob.deleteMany({});
    video = lasting("PT10M");
    arrange();
    await start(user);
    const answer = await ask(user);
    assert.equal(answer.status, 422);
    assert.equal(answer.message, SILENT);
    assert.equal((await post(user)).status, 422);
  }
  assert.equal(gladiaStarts().length, 0);
  assert.equal(await ErrorReport.countDocuments(), 0);
  await age("failedAt", 11);
  assert.equal((await post(user)).status, 200);
});

test("an answer that was cut off, empty or very short is not used", async () => {
  const user = await newUser();
  delete process.env.GLADIA_API_KEY;
  for (const bad of [answers(NOTES, "MAX_TOKENS"), answers(""), answers("Too short.")]) {
    await TranscriptJob.deleteMany({});
    gemini = bad;
    await start(user);
    assert.equal(await saved(), undefined);
    assert.equal((await ask(user)).status, 503);
  }
});

test("if the picture rate is refused, the start of the video is sent without it", async () => {
  video = lasting("PT2H");
  const parts = [];
  gemini = (body) => {
    parts.push(body.contents[0].parts[0]);
    return parts.length === 1 ? refuses(400, "Unsupported video metadata")() : answers(NOTES)();
  };
  await start(await newUser());
  assert.equal(await saved(), NOTES.trim());
  assert.deepEqual(parts[0].videoMetadata, { fps: 0.071, endOffset: "5400s" });
  assert.deepEqual(parts[1].videoMetadata, { endOffset: "1960s" });
});

test("videos of every length fit into one request", () => {
  for (const minutes of [2, 30, 90, 200]) {
    const { fps, endOffset } = videoSampling(minutes * 60);
    const used = Math.min(minutes, 90) * 60;
    assert.ok(fps > 0 && fps <= 1);
    assert.ok(used * (32 + 70 * fps) <= 200_000, `${minutes} minutes`);
    assert.equal(endOffset, minutes > 90 ? "5400s" : undefined);
  }
  assert.equal(videoSampling(120).fps, 1);
  assert.equal(videoSampling(null).endOffset, undefined);
});

test("Gladia finding no words means there is no quiz; other Gladia trouble means try again", async () => {
  const user = await newUser();
  const failures = [
    [jobReply("error"), 503],
    [() => new Response("", { status: 404 }), 503],
    [jobReply("done", "  "), 422],
  ];
  for (const [failure, status] of failures) {
    await TranscriptJob.deleteMany({});
    gladia = gladiaSays(failure);
    await start(user);
    assert.equal((await ask(user)).status, status);
    assert.equal((await job()).status, "failed");
  }
});

test("a passing problem is not a failure, but 20 minutes are", async () => {
  const user = await newUser();
  gladia = gladiaSays(() => new Response("", { status: 500 }));
  await start(user);
  assert.equal((await ask(user)).status, 200);
  await age("startedAt", 21);
  assert.equal((await ask(user)).status, 503);
});

test("after a failed service a new try comes after 1 minute, a new Gladia job after 10", async () => {
  const user = await newUser();
  gladia = gladiaSays(jobReply("error"));
  await start(user);
  await ask(user);
  assert.equal((await post(user)).status, 503);

  await age("failedAt", 2);
  await start(user);
  assert.equal(gladiaStarts().length, 1);
  assert.equal((await job()).reasons.gladia, "tried a short while ago");

  await age("failedAt", 2);
  await age("gladiaAt", 11);
  await start(user);
  assert.equal(gladiaStarts().length, 2);
});

test("two people starting together make one job", async () => {
  gemini = refuses(503);
  const users = [await newUser(), await newUser()];
  const replies = await together(2, (i) => post(users[i]));
  await settle();
  assert.ok(replies.every((reply) => reply.status === 200));
  assert.equal(gladiaStarts().length, 1);
  assert.equal(await TranscriptJob.countDocuments(), 1);
});

test("an abandoned job is taken over after 5 minutes", async () => {
  const user = await newUser();
  await TranscriptJob.create({ _id: videoId });
  await age("startedAt", 4);
  await start(user);
  assert.equal(geminiCalls().length + gladiaStarts().length, 0);
  await age("startedAt", 6);
  assert.equal((await ask(user)).status, 503);
  await start(user);
  assert.equal((await job()).gladiaId, "job/1");
});

test("the owner's check says for each way whether it works, and saves nothing", async () => {
  const check = (secret) =>
    api("GET", "cron/check-video", { query: `?videoId=${videoId}`, headers: secret && { authorization: `Bearer ${secret}` } });
  assert.equal((await check()).status, 401);
  assert.equal((await check("wrong")).status, 401);
  assert.equal(sent.length, 0);

  gemini = answers(NOTES);
  const good = await check("cron-secret");
  assert.equal(good.youtubeDataApi, "works");
  assert.equal(good.gemini, "works");
  assert.equal(good.gladia, "works");
  assert.match(good.captions, /./);
  assert.notEqual(good.captions, "works");

  captions = "Words.";
  gemini = refuses(403, `key ${geminiKey} is not allowed`);
  delete process.env.GLADIA_API_KEY;
  const mixed = await check("cron-secret");
  assert.equal(mixed.captions, "works");
  assert.equal(mixed.gladia, "no key");
  assert.match(mixed.gemini, /403/);
  assert.equal(await VideoQuiz.countDocuments(), 0);
  assert.equal(await TranscriptJob.countDocuments(), 0);
  await noKeyShown(good, mixed);
});
