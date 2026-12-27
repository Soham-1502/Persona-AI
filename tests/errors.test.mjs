import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { api, load, logs, mails, model, newNetwork, newUser, setAiReply, setMailError, together, User } from "./helpers/app.mjs";

const ErrorReport = await model("ErrorReport");
const JobRun = await model("JobRun");
const RateLimit = await model("RateLimit");
const Reminder = await model("reminder.model");
const { reportError } = await load("lib/report-error.js");
const { sendErrorReports } = await load("lib/error-emails.js");
const { route } = await load("lib/api.js");
const { PAGES } = await load("lib/error-places.js");
const { onRequestError } = await load("instrumentation.js");

beforeEach(async () => {
  await Promise.all([ErrorReport, JobRun, RateLimit, Reminder].map((m) => m.deleteMany({})));
  mails.length = 0;
  setMailError(null);
  process.env.NEXT_RUNTIME = "nodejs";
});

const rows = () => ErrorReport.find().lean();
const stored = async () => JSON.stringify(await rows());
const owner = () => mails.filter((mail) => mail.to === "admin@example.com");
const cron = (path) => api("GET", `cron/${path}`, { headers: { authorization: "Bearer cron-secret" } });
const HOUR = 60 * 60 * 1000;

test("the same error 20 times at once is one row with count 20", async () => {
  await together(20, () => reportError("GET /api/x", new Error("broke")));
  const all = await rows();
  assert.equal(all.length, 1);
  assert.equal(all[0].count, 20);
});

test("numbers and IDs don't make new kinds, and real IDs are not stored", async () => {
  const fail = route(async () => {
    throw new Error(`No item 6b0000000000000000000001 after 3 tries`);
  });
  for (const id of ["6b00000000000000000000aa", "6b00000000000000000000bb"]) {
    const answer = await fail(new Request(`http://test/api/dashboard/reminders/${id}?key=hidden`), {
      params: Promise.resolve({ id }),
    });
    assert.equal(answer.status, 500);
  }
  const [row, ...others] = await rows();
  assert.equal(others.length, 0);
  assert.equal(row.place, "GET /api/dashboard/reminders/[id]");
  assert.equal(row.count, 2);
  assert.doesNotMatch(await stored(), /6b0000|hidden/);
});

test("a failing route answers as usual when the report can't be saved or takes too long", async () => {
  const fail = route(async () => {
    throw new Error("broke");
  });
  const { updateOne } = ErrorReport;
  for (const broken of [() => Promise.reject(new Error("no database")), () => new Promise(() => {})]) {
    ErrorReport.updateOne = broken;
    const started = Date.now();
    const answer = await fail(new Request("http://test/api/x"));
    ErrorReport.updateOne = updateOne;
    assert.equal(answer.status, 500);
    assert.equal((await answer.json()).message, "Something went wrong. Please try again.");
    assert.ok(Date.now() - started < 4000);
  }
});

test("email addresses and what a person wrote are not stored", async () => {
  await reportError("GET /api/a", new Error('Could not save "my secret diary entry" for someone@example.com'));
  await reportError("GET /api/b", new SyntaxError('Unexpected token, "my secret diary" is not JSON'));
  await reportError("GET /api/c", Object.assign(new Error("400 {}"), { headers: {}, error: { error: { message: "bad", failed_generation: "my secret diary" } } }));
  assert.equal((await rows()).length, 3);
  assert.doesNotMatch(await stored(), /secret|diary|example\.com/);
});

test("expected answers are not reported", async () => {
  await api("POST", "auth/login", { body: { email: "nobody@example.com", password: "wrong-password" } });
  await api("GET", "notifications");
  assert.equal((await rows()).length, 0);
});

test("a page that fails on the server is stored once, by its pattern", async () => {
  const error = new Error("page broke");
  const context = { routePath: "/app/(landing)/u/[username]/page", routeType: "render" };
  await onRequestError(error, { path: "/u/somebody" }, context);
  await onRequestError(error, { path: "/u/somebody" }, context);
  const [row] = await rows();
  assert.equal(row.place, "/u/[username]");
  assert.equal(row.count, 1);
});

test("the list of pages matches the app", () => {
  const found = readdirSync(new URL("../app", import.meta.url), { recursive: true })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /(^|\/)page\.jsx$/.test(file))
    .map((file) => `/${file}`.replace(/\/\([^/]*\)|\/page\.jsx$/g, "") || "/");
  assert.deepEqual([...PAGES].sort(), found.sort());
});

const send = (body, headers = newNetwork()) => api("POST", "errors", { body, headers });
const report = { name: "TypeError", message: "x is not a function", path: "/micro-learning/video/dQw4w9WgXcQ", line: "at f (/_next/a.js:1:2)" };

test("a browser error is stored without real IDs", async () => {
  assert.equal((await send(report)).status, 200);
  const [row] = await rows();
  assert.equal(row.source, "browser");
  assert.equal(row.place, "/micro-learning/video/[videoId]");
  assert.equal((await send({ ...report, path: "/john@example.com/diary", message: "other" })).status, 200);
  assert.doesNotMatch(await stored(), /dQw4w9WgXcQ|john|diary/);
  await send({ ...report, name: "SyntaxError", message: "Unexpected my diary" });
  assert.doesNotMatch(await stored(), /diary/);
});

test("browser errors: long, unknown, too many and foreign requests are refused", async () => {
  assert.equal((await send({ ...report, message: "x".repeat(501) })).status, 400);
  assert.equal((await send({ ...report, userId: "1" })).status, 400);
  assert.equal((await send({ ...report, name: 5 })).status, 400);
  assert.equal((await send(report, { ...newNetwork(), origin: "https://elsewhere.example" })).status, 403);
  assert.equal((await rows()).length, 0);

  const network = newNetwork();
  for (let i = 0; i < 20; i++) assert.equal((await send(report, network)).status, 200);
  assert.equal((await send(report, network)).status, 429);
});

test("at most 200 kinds of browser errors are kept", async () => {
  const now = new Date();
  await ErrorReport.insertMany(
    Array.from({ length: 200 }, (_, i) => ({ _id: `k${i}`, place: "/", source: "browser", text: "t", count: 1, lastSeen: now })),
  );
  await send(report);
  await reportError("GET /api/x", new Error("server errors are still stored"));
  assert.equal(await ErrorReport.countDocuments({ source: "browser" }), 200);
  assert.equal(await ErrorReport.countDocuments({ source: "server" }), 1);
});

test("several new errors make one email, server errors first, with HTML as text", async () => {
  await send({ ...report, message: "<img src=x onerror=alert(1)>" });
  await reportError("GET /api/x", new Error("broke"));
  await Promise.all([sendErrorReports(), sendErrorReports()]);
  assert.equal(owner().length, 1);
  const { subject, html } = owner()[0];
  assert.equal(subject, "PersonaAI: 2 new errors");
  assert.doesNotMatch(html, /<img/);
  assert.ok(html.indexOf("Server error at GET /api/x") < html.indexOf("Browser error at"));
});

test("a kind is emailed again after a day, and only if it happened again", async () => {
  const again = () => reportError("GET /api/x", new Error("broke"));
  const yesterday = () => ErrorReport.updateMany({}, { emailedAt: new Date(Date.now() - 25 * HOUR) });
  await again();
  await sendErrorReports();
  await again();
  await sendErrorReports();
  assert.equal(owner().length, 1);
  await yesterday();
  await sendErrorReports();
  assert.equal(owner().length, 2);
  await yesterday();
  await sendErrorReports();
  assert.equal(owner().length, 2);
});

const newKind = (i, source) =>
  ErrorReport.create({ _id: `${source}${i}`, place: "/", source, text: "t", count: 1, lastSeen: new Date(), pending: true });

test("at most 3 emails a day for browser errors alone, and 10 in all", async () => {
  for (let i = 0; i < 5; i++) {
    await newKind(i, "browser");
    await sendErrorReports();
  }
  assert.equal(owner().length, 3);
  for (let i = 0; i < 12; i++) {
    await newKind(i, "server");
    await sendErrorReports();
  }
  assert.equal(owner().length, 10);
  assert.ok((await ErrorReport.countDocuments({ pending: true })) > 0); // they wait for tomorrow
});

test("an email that fails is tried again", async () => {
  await reportError("GET /api/x", new Error("broke"));
  setMailError("Gmail is down");
  await sendErrorReports();
  setMailError(null);
  assert.equal((await ErrorReport.findOne()).pending, true);
  await sendErrorReports();
  assert.equal(owner().length, 1);
  assert.equal((await RateLimit.findOne({ _id: /^error-mail:/ })).count, 1);
});

test("the 15-minute job sends the report", async () => {
  await reportError("GET /api/x", new Error("broke"));
  assert.equal((await cron("reminders")).status, 200);
  assert.equal(owner().length, 1);
});

test("a stopped job is reported once, and not before it has run", async () => {
  const stopped = (subject) => owner().filter((mail) => mail.subject.includes(subject)).length;
  await cron("daily");
  await cron("reminders");
  await JobRun.deleteMany({});
  await cron("daily");
  assert.equal(stopped("has stopped"), 0);

  await cron("reminders");
  await JobRun.updateOne({ _id: "reminders" }, { finishedAt: new Date(Date.now() - 3 * HOUR) });
  await cron("daily");
  await cron("daily");
  assert.equal(stopped("reminder job has stopped"), 1);

  await JobRun.updateOne({ _id: "daily" }, { finishedAt: new Date(Date.now() - 27 * HOUR) });
  await cron("reminders");
  await cron("reminders");
  assert.equal(stopped("daily job has stopped"), 1);
});

test("without the database, only the first run of the hour writes", async (t) => {
  const { mongoose: cached } = globalThis;
  const { conn, promise } = cached;
  const at = async (minute) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date(`2026-03-10T06:${minute}:00Z`) });
    cached.conn = null;
    cached.promise = Promise.reject(new Error("no database"));
    cached.promise.catch(() => {});
    const answer = await cron("reminders");
    t.mock.timers.reset();
    cached.conn = conn;
    cached.promise = promise;
    return answer.status;
  };
  assert.equal(await at("05"), 500);
  assert.equal(await at("20"), 500);
  assert.equal(owner().length, 1);
  assert.match(owner()[0].subject, /database can't be reached/);
});

test("a push service's refusal is reported, an ended subscription is not", async () => {
  const user = await newUser({
    settings: { push: true },
    pushSubscriptions: [{ endpoint: "https://fcm.googleapis.com/fcm/send/private-address", keys: { p256dh: "p", auth: "a" } }],
  });
  const send = globalThis.standIns.sendNotification;
  const { sendPush } = await load("lib/push.js");
  for (const statusCode of [500, 410]) {
    globalThis.standIns.sendNotification = async () => {
      throw Object.assign(new Error("refused"), { statusCode });
    };
    await sendPush(await User.findById(user.id), { title: "t" });
  }
  globalThis.standIns.sendNotification = send;
  const all = await rows();
  assert.equal(all.length, 1);
  assert.match(all[0].text, /answered 500/);
  assert.doesNotMatch(await stored(), /private-address/);
});
