// The mentor's history list: pages of short entries, and one full chat when it is opened.
import assert from "node:assert/strict";
import { test } from "node:test";
import { api, model, newUser } from "./helpers/app.mjs";

const ChatSession = await model("chatSession.model");

const list = ({ token }, params = {}) =>
  api("GET", "mentor/history", { token, query: `?${new URLSearchParams(params)}` });
const message = (role, text) => ({ id: "1", role, text, timestamp: new Date() });
let count = 0;
/** A stored chat. Chats of one test get the same time unless one is given. */
const chat = (user, extra = {}) =>
  ChatSession.collection.insertOne({
    userId: user.id,
    sessionId: `chat-${++count}`,
    title: `Chat ${count}`,
    messages: [message("ai", "Hello"), message("user", `message ${count}`)],
    isDeleted: false,
    isArchived: false,
    updatedAt: new Date("2026-01-01"),
    ...extra,
  });

test("the list shows no message text but a short preview", async () => {
  const user = await newUser();
  const long = "a".repeat(200);
  await chat(user, { messages: [message("ai", "Greeting"), message("user", long), message("ai", "Secret reply")] });
  const { data, nextCursor } = await list(user);
  assert.deepEqual(Object.keys(data[0]).sort(), ["isArchived", "messageCount", "preview", "sessionId", "title", "updatedAt"]);
  assert.equal(data[0].messageCount, 3);
  assert.equal(data[0].preview, "a".repeat(120));
  assert.ok(!JSON.stringify(data).includes("Secret reply"));
  assert.equal(nextCursor, null);
});

test("saving and archiving answer with the short fields too", async () => {
  const { token } = await newUser();
  const messages = [message("user", "hi"), message("ai", "Hidden reply")];
  const saved = await api("POST", "mentor/history", { token, body: { sessionId: "short", messages } });
  const moved = await api("PATCH", "mentor/history/archive", { token, body: { sessionId: "short", isArchived: true } });
  for (const answer of [saved, moved]) {
    assert.equal(answer.status, 200);
    assert.equal(answer.data.messageCount, 2);
    assert.equal(answer.data.messages, undefined);
  }
});

test("pages of 30 miss nothing, even when chats have the same time", async () => {
  const user = await newUser();
  for (let i = 0; i < 65; i++) await chat(user, i < 40 ? {} : { updatedAt: new Date("2026-02-01") });
  const pages = [];
  let cursor;
  do {
    const page = await list(user, cursor ? { cursor } : {});
    pages.push(page.data);
    cursor = page.nextCursor;
  } while (cursor);
  assert.deepEqual(pages.map((page) => page.length), [30, 30, 5]);
  assert.equal(new Set(pages.flat().map((c) => c.sessionId)).size, 65);
  assert.ok(pages[0].slice(0, 25).every((c) => c.updatedAt.startsWith("2026-02-01")), "newest first");
  assert.equal((await list(user, { cursor: "nonsense" })).status, 400);
});

test("each tab has its own chats, and search looks inside every message, as plain text", async () => {
  const user = await newUser();
  await chat(user, { sessionId: "deep", messages: [message("ai", "a"), message("user", "b"), message("ai", "The Walrus (.*) says hi")] });
  await chat(user, { sessionId: "titled", title: "walrus talk" });
  await chat(user, { sessionId: "shelved", title: "old walrus", isArchived: true });
  await chat(user, { sessionId: "other words" });
  const found = async (params) => (await list(user, params)).data.map((c) => c.sessionId).sort();

  assert.deepEqual(await found({ q: "WALRUS" }), ["deep", "titled"]);
  assert.deepEqual(await found({ q: "walrus", archived: "true" }), ["shelved"]);
  assert.deepEqual(await found({ archived: "true" }), ["shelved"]);
  assert.deepEqual(await found({ q: "(.*)" }), ["deep"]);
  assert.deepEqual(await found({ q: ".*(" }), []);
  assert.equal((await list(user, { q: "x".repeat(101) })).status, 400);
});

test("another user's chats and deleted chats are never listed, found or opened", async () => {
  const user = await newUser();
  const other = await newUser();
  await chat(other, { sessionId: "theirs", title: "narwhal" });
  await chat(user, { sessionId: "gone", title: "narwhal", isDeleted: true });
  await chat(user, { sessionId: "mine", title: "narwhal" });

  assert.deepEqual((await list(user, { q: "narwhal" })).data.map((c) => c.sessionId), ["mine"]);
  const open = async (sessionId) => list(user, { sessionId });
  assert.equal((await open("theirs")).status, 404);
  assert.equal((await open("gone")).status, 404);
  assert.equal((await open("mine")).data.messages.length, 2);
});
