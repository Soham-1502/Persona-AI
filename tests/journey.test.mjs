import assert from "node:assert/strict";
import { test } from "node:test";
import { api, fetchReplies, load, model, newUser, together, User } from "./helpers/app.mjs";

const { CATEGORIES, categoryOfPlaylist, goalPicks, SUBJECT_VOICES, SUBJECTS } = await load("lib/skill-catalog.js");
const { ACADEMIC_PLAYLIST_MAP, CATEGORY_MAP } = await load("lib/data.js");
const LessonProgress = await model("LessonProgress");
const VideoQuiz = await model("VideoQuiz");
const Claim = await model("Claim");

const communication = CATEGORIES.find((category) => category.slug === "communication");
const playlistId = communication.playlists[0];
const videoId = "abcdefghijk";
await VideoQuiz.create({
  videoId,
  transcript: "Words about listening.",
  mcqs: [{ question: "Q", options: ["A", "B", "C", "D"], answer: "B", explanation: "E" }],
});

const watch = (token, body = {}) => api("POST", "micro-learning/journey", { token, body: { videoId, playlistId, ...body } });
const journey = (token, query = "") => api("GET", "micro-learning/journey", { token, query });
const grade = (token, body = {}) =>
  api("POST", "micro-learning/attempt", { token, body: { videoId, playlistId, sessionId: "s", answers: { 0: "B" }, ...body } });

test("every shown category has playlists, every playlist is shown, and slugs are unique", () => {
  assert.ok(CATEGORIES.every((category) => category.playlists.length));
  assert.equal(new Set(CATEGORIES.map((category) => category.slug)).size, CATEGORIES.length);
  for (const [slug, ids] of Object.entries({ ...CATEGORY_MAP, ...ACADEMIC_PLAYLIST_MAP })) {
    for (const id of ids.split(",").filter(Boolean)) {
      assert.ok(categoryOfPlaylist(id, slug)?.playlists.includes(id), `${slug}: ${id} is shown nowhere`);
    }
  }
  assert.ok(CATEGORIES.some((category) => category.slug === "ui-ux"));
  assert.ok(CATEGORIES.some((category) => category.slug === "architecture"));
  assert.ok(!CATEGORIES.some((category) => category.slug === "economics"));
  assert.deepEqual(goalPicks("interviews", "presence"), ["posture", "confidence"]);
  assert.deepEqual(goalPicks(null, null), []);
});

test("every skill has a voice, and no two personality skills have the same one", () => {
  const complete = (voice) => ["amp", "freq", "speed", "spread", "lag"].every((key) => Number.isFinite(voice?.[key]));
  assert.ok(CATEGORIES.every((category) => complete(category.voice)));
  assert.ok(Object.keys(SUBJECTS).every((group) => complete(SUBJECT_VOICES[group])));
  const own = CATEGORIES.filter((category) => category.group === "personality");
  assert.equal(new Set(own.map((category) => JSON.stringify(category.voice))).size, own.length);
});

test("a watched video is saved once and is not done", async () => {
  const user = await newUser();
  await together(4, () => watch(user.token));
  assert.equal(await LessonProgress.countDocuments({ userId: user.id }), 1);
  const way = await journey(user.token, `?playlistId=${playlistId}`);
  assert.deepEqual([way.watched, way.done], [[videoId], []]);
  assert.deepEqual(way.categories.communication, { watched: 1, done: 0 });
  assert.deepEqual(way.playlists[playlistId], { watched: 1, done: 0 });
  assert.equal(way.lastCategory, "communication");
});

test("the browser cannot set done, and grading the quiz does", async () => {
  const user = await newUser();
  await watch(user.token, { doneAt: new Date(), done: true, field: "doneAt" });
  assert.equal((await LessonProgress.findOne({ userId: user.id })).doneAt, undefined);

  assert.equal((await grade(user.token)).status, 200);
  await grade(user.token, { sessionId: "again" });
  assert.equal(await LessonProgress.countDocuments({ userId: user.id }), 1);
  const way = await journey(user.token, `?playlistId=${playlistId}`);
  assert.deepEqual([way.done, way.watched], [[videoId], []]);
  assert.deepEqual(way.categories.communication, { watched: 1, done: 1 });
});

test("unknown playlists are refused", async () => {
  const user = await newUser();
  assert.equal((await watch(user.token, { playlistId: "PL_not_in_the_catalogue" })).status, 400);
  assert.equal(await LessonProgress.countDocuments({ userId: user.id }), 0);
  // The quiz is still graded, without the playlist
  assert.equal((await grade(user.token, { playlistId: "PL_not_in_the_catalogue" })).status, 200);
  assert.equal((await LessonProgress.findOne({ userId: user.id })).playlistId, undefined);
});

test("one user never sees another's progress, and lessons finished earlier still get their tick", async () => {
  const [one, other] = [await newUser(), await newUser()];
  await watch(one.token);
  await Claim.create({ _id: `ml-quiz-xp:${one.id}:oldoldold12` });
  assert.deepEqual((await journey(one.token, `?playlistId=${playlistId}`)).done, ["oldoldold12"]);
  const theirs = await journey(other.token, `?playlistId=${playlistId}`);
  assert.deepEqual([theirs.categories, theirs.playlists, theirs.done, theirs.watched], [{}, {}, [], []]);
});

test("the lesson in progress leads back to the stage where it was left", async () => {
  const user = await newUser();
  await api("POST", "micro-learning/active-session", {
    token: user.token,
    body: { sessionId: "s1", gameType: "mcq", quizState: { stage: "video", videoId, playlistId, videoTitle: "Listening" } },
  });
  const { current, lastCategory } = await journey(user.token);
  assert.equal(current.href, `/micro-learning/video/${videoId}?sessionId=s1&list=${playlistId}`);
  assert.equal(current.title, "Listening");
  assert.equal(lastCategory, "communication");
});

test("a playlist of 120 videos is read in three pages, without removed or double videos", async () => {
  const { token } = await newUser();
  const all = Array.from({ length: 120 }, (_, i) => `video${String(i).padStart(6, "0")}`);
  all[60] = all[59]; // added twice
  fetchReplies.set("youtube/v3/playlistItems", () => {
    throw new Error("replaced below");
  });
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const address = new URL(url);
    if (address.pathname.endsWith("playlistItems")) {
      const from = Number(address.searchParams.get("pageToken") || 0);
      return Response.json({
        items: all.slice(from, from + 50).map((id) => ({ contentDetails: { videoId: id } })),
        ...(from + 50 < all.length && { nextPageToken: String(from + 50) }),
      });
    }
    if (address.pathname.endsWith("videos")) {
      // The third video was removed. YouTube answers in its own order.
      const ids = address.searchParams.get("id").split(",").filter((id) => id !== "video000002").reverse();
      return Response.json({ items: ids.map((id) => ({ id, snippet: { channelId: "c" } })) });
    }
    if (address.pathname.endsWith("channels")) return Response.json({ items: [] });
    return real(url, init);
  };
  const found = [];
  let pageToken = "";
  let pages = 0;
  do {
    const page = await api("GET", "micro-learning/playlist-details", { token, query: `?playlistId=${playlistId}&pageToken=${pageToken}` });
    found.push(...page.videos.map((video) => video.id));
    pageToken = page.nextPageToken || "";
    pages++;
  } while (pageToken);
  globalThis.fetch = real;
  fetchReplies.delete("youtube/v3/playlistItems");

  assert.equal(pages, 3);
  assert.deepEqual(found, [...new Set(all)].filter((id) => id !== "video000002"));
});

test("when YouTube fails for every playlist, the answer is an error, not an empty list", async () => {
  const { token } = await newUser();
  fetchReplies.set("youtube/v3/playlists?", () => new Response("", { status: 403 }));
  const answer = await api("GET", "micro-learning/playlists", { token, query: `?ids=${playlistId}` });
  assert.equal(answer.status, 500);
  fetchReplies.delete("youtube/v3/playlists?");
});

test("deleting the account erases the progress", async () => {
  const user = await newUser();
  await watch(user.token);
  const body = { email: user.email, password: "original1" };
  assert.equal((await api("DELETE", "auth/account", { token: user.token, body })).status, 200);
  assert.equal(await LessonProgress.countDocuments({ userId: user.id }), 0);
  assert.equal(await User.countDocuments({ _id: user.id }), 0);
});
