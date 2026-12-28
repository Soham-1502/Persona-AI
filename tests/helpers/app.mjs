// Starts a temporary database and gives the tests simple ways to call the app's routes.
// It always makes its own database, because the tests delete everything in it.
import { createRequire, register } from "node:module";
import { after } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server-core";

register("./hooks.mjs", import.meta.url);
const { background } = await import("./next-server.mjs");
/** Waits for what routes do after they have answered. */
export const settle = () => Promise.all(background.splice(0));
const root = new URL("../../", import.meta.url);
const require = createRequire(import.meta.url);

const mongo = await MongoMemoryServer.create();
for (const name of Object.keys(process.env)) {
  if (/^(GROQ|GEMINI)_API_KEY/i.test(name)) delete process.env[name];
}
Object.assign(process.env, {
  MONGO_URI: mongo.getUri(),
  JWT_SECRET: "test-secret",
  CRON_SECRET: "cron-secret",
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: "public",
  VAPID_PRIVATE_KEY: "private",
  EMAIL_USER: "admin@example.com",
  EMAIL_PASS: "x",
  NEXT_PUBLIC_GOOGLE_CLIENT_ID: "our-app",
  YOUTUBE_API_KEY: "youtube-key",
  GROQ_API_KEY: "gsk_stand_in_key_for_tests",
  OPENAI_API_KEY: "sk-stand-in-key-for-tests",
});

// ── Stand-ins for the outside world ─────────────────────────────────────
export const mails = [];
export const aiRequests = [];
export const logs = [];
/** Push messages sent, as { endpoint, title, body }. */
export const pushes = [];
const state = { aiReply: "{}", mailError: null };

/**
 * The text every AI service answers with. null means that all of them fail, and an Error is thrown.
 * A function is asked for each call: (service, model) => reply. `hang` never answers.
 */
export const setAiReply = (reply) => (state.aiReply = reply);
export const hang = Symbol("no answer");
/** Every AI call made, as "service model". */
export const aiCalls = [];
export const setMailError = (error) => (state.mailError = error);

async function askAi(request, service, signal, model = request.model) {
  aiRequests.push(JSON.stringify(request));
  aiCalls.push(`${service} ${model}`);
  let aiReply = typeof state.aiReply === "function" ? state.aiReply(service, model) : state.aiReply;
  if (aiReply === hang) {
    await new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
  }
  if (aiReply instanceof Error) throw aiReply;
  if (aiReply === null) throw Object.assign(new Error("AI is down"), { status: 400 });
  if (typeof aiReply !== "string") aiReply = JSON.stringify(aiReply);
  if (request.stream) {
    return (async function* () {
      yield { choices: [{ delta: { content: aiReply } }] };
    })();
  }
  return { choices: [{ message: { content: aiReply } }], text: aiReply };
}

globalThis.standIns = {
  askAi: (request, options) => askAi(request, "groq", options?.signal),
  sendMail: async (mail) => {
    if (state.mailError) throw new Error(state.mailError);
    mails.push(mail);
  },
  sendNotification: async ({ endpoint }, payload) => {
    pushes.push({ endpoint, ...JSON.parse(payload) });
  },
};
// OpenAI and Gemini use fetch. Anything else that tries to leave the computer fails.
export const fetchReplies = new Map();
globalThis.fetch = async (url, init) => {
  const address = String(url?.url ?? url);
  const failed = (error) => {
    if (init.signal?.aborted) throw error;
    return Response.json({ error: { message: error.message } }, { status: error.status ?? 400 });
  };
  if (address.includes("api.openai.com")) {
    return askAi(JSON.parse(init.body), "openai", init.signal).then((reply) => Response.json(reply), failed);
  }
  if (address.includes("generativelanguage.googleapis.com")) {
    const model = address.match(/models\/([^:]+):/)[1];
    return askAi(JSON.parse(init.body), "gemini", init.signal, model).then(
      ({ text }) => Response.json({ candidates: [{ content: { role: "model", parts: [{ text }] } }] }),
      failed,
    );
  }
  for (const [part, reply] of fetchReplies) if (address.includes(part)) return reply(init);
  throw new Error(`Unexpected request to ${address}`);
};
for (const level of ["log", "warn", "error"]) console[level] = (...parts) => logs.push(parts.map(String).join(" "));

/** Google accepts only these tokens. */
export const googleTokens = new Map();
const { OAuth2Client } = require("google-auth-library");
OAuth2Client.prototype.verifyIdToken = async ({ idToken }) => {
  if (!googleTokens.has(idToken)) throw new Error("bad signature");
  return { getPayload: () => googleTokens.get(idToken) };
};
OAuth2Client.prototype.getTokenInfo = async (token) => ({ aud: token === "other-app" ? "someone-else" : "our-app" });

// ── The app ─────────────────────────────────────────────────────────────
export const load = (path) => import(new URL(path, root).href);
export const model = async (file, name = "default") => {
  const found = (await load(`models/${file}.js`))[name];
  await found.init(); // waits for the unique indexes
  return found;
};

const connection = (await (await load("lib/db.js")).default()).connection;
export const db = connection.db;
export const User = await model("User");
after(async () => {
  await connection.close();
  await mongo.stop();
});

/**
 * Calls a route: api("POST", "inquizzo/ask", { token, body }).
 * Returns the JSON answer, with the HTTP status as `status`.
 */
export async function api(method, path, { token, body, query = "", params = {}, headers = {} } = {}) {
  const handler = (await load(`app/api/${path}/route.js`))[method];
  const request = new Request(`http://test/api/${path}${query}`, {
    method,
    headers: { ...(token && { cookie: `persona_session=${token}` }), ...headers },
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  });
  const response = await handler(request, { params: Promise.resolve(params) });
  const answer = await response.json().catch(() => ({}));
  const cookie = response.headers.get("set-cookie");
  return { ...answer, status: response.status, ...(cookie && { cookie }) };
}

let count = 0;
/** A new user: { id, token, email }. The password is "original1". */
export async function newUser(extra = {}) {
  const name = `user${++count}`;
  const user = await User.create({
    username: name,
    email: `${name}@example.com`,
    password: "original1",
    firstName: "Test",
    lastName: "User",
    ...extra,
  });
  return { id: user._id, token: user.generateAuthToken(), email: user.email };
}

// Replies about codes are held back for a few seconds in the app. Not needed here.
export const { timing } = await load("lib/email-codes.js");
timing.minReplyMs = 0;

let networks = 0;
/** Headers that make a request come from a new network, so that limits don't add up between tests. */
export const newNetwork = () => ({ "x-forwarded-for": `10.0.${Math.floor(++networks / 250)}.${networks % 250}` });

/** Runs the same call many times at the same moment. */
export const together = (times, work) => Promise.all(Array.from({ length: times }, (_, i) => work(i)));
