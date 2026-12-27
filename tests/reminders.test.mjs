import assert from "node:assert/strict";
import { test } from "node:test";
import { api, load, mails, model, newUser, pushes, together, User } from "./helpers/app.mjs";

const Reminder = await model("reminder.model");
const Notification = await model("notification.model");
const ChatSession = await model("chatSession.model");
const { runReminderJob } = await load("services/reminders/ReminderRunner.js");
const { dueText } = await load("lib/due-text.js");
const { formatDate } = await load("app/components/dashboard/Reminder/utils/formatDate.js");

const soon = (ms) => new Date(Date.now() + ms).toISOString();
const add = async ({ token }, body) => (await api("POST", "dashboard/reminders", { token, body })).data;
const change = ({ token }, id, body) =>
  api("PATCH", "dashboard/reminders/[id]", { token, params: { id: String(id) }, body });
const notifications = async ({ token }) => (await api("GET", "notifications", { token })).data.length;

test("only the owner can change a reminder, and only its normal fields", async () => {
  const user = await newUser();
  const other = await newUser();
  const reminder = await add(user, { title: "T", date: "2090-01-01", userId: other.id, isDeleted: true });
  assert.equal(String(reminder.userId), String(user.id));
  await change(user, reminder._id, { title: "New", userId: other.id, isDeleted: true });
  const saved = await Reminder.findById(reminder._id);
  assert.equal(saved.title, "New");
  assert.equal(String(saved.userId), String(user.id));
  assert.equal(saved.isDeleted, false);
  assert.equal((await change(other, reminder._id, { title: "hacked" })).status, 404);
});

test("a due reminder is delivered once, however many pages are open", async () => {
  const user = await newUser();
  await add(user, { title: "Due", date: soon(-1000) });
  await together(15, () => notifications(user));
  assert.equal(await Notification.countDocuments({ userId: user.id }), 1);
});

test("un-ticking a delivered reminder keeps it quiet until it gets a new time", async () => {
  const user = await newUser();
  const { _id } = await add(user, { title: "Due", date: soon(-1000) });
  assert.equal(await notifications(user), 1);
  await change(user, _id, { status: "pending" });
  assert.equal(await notifications(user), 1);
  await change(user, _id, { date: soon(300) });
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(await notifications(user), 2);
});

test("a reminder that can't be delivered doesn't hold up the next one", async () => {
  const user = await newUser();
  await add(user, { title: "BAD", date: soon(-5000) });
  await add(user, { title: "good", date: soon(-1000) });
  const { save } = Notification.prototype;
  Notification.prototype.save = function (...args) {
    if (this.message.includes("BAD")) throw new Error("refused");
    return save.apply(this, args);
  };
  assert.equal((await runReminderJob({ userId: user.id })).triggered, 1);
  Notification.prototype.save = save;
  assert.equal((await runReminderJob({ userId: user.id })).triggered, 1);
});

test("the daily run needs its secret, and mails each summary once to those who want it", async () => {
  const user = await newUser();
  await newUser();
  await User.updateOne({ _id: user.id }, { "settings.reminderEmails": true });
  const run = (secret) => api("GET", "cron/daily", { headers: { authorization: `Bearer ${secret}` } });
  assert.equal((await run("wrong")).status, 401);
  mails.length = 0;
  await Promise.all([run("cron-secret"), run("cron-secret")]);
  assert.deepEqual(mails.map((mail) => mail.to), [user.email]);
  assert.match(mails[0].subject, /daily summary/);
});

test("a reminder that has rung stays pending until it is ticked or gets a new time", async () => {
  const user = await newUser();
  const { _id } = await add(user, { title: "Due", date: soon(-1000) });
  await together(15, () => notifications(user));
  assert.equal(await notifications(user), 1);
  let saved = await Reminder.findById(_id);
  assert.equal(saved.status, "pending");
  assert.equal(saved.completedAt, null);
  assert.ok(saved.notifiedAt);

  await change(user, _id, { date: soon(300) });
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(await notifications(user), 2);

  await change(user, _id, { status: "completed" });
  saved = await Reminder.findById(_id);
  assert.equal(saved.status, "completed");
  assert.ok(saved.completedAt);
  assert.equal(await notifications(user), 2);
});

test("the daily email separates coming and overdue reminders", async () => {
  const [both, late, none] = [await newUser(), await newUser(), await newUser()];
  const ids = [both, late, none].map((user) => user.id);
  await User.updateMany({ _id: { $in: ids } }, { "settings.reminderEmails": true });
  await add(both, { title: "soon", date: soon(60 * 60 * 1000) });
  await add(both, { title: "late", date: soon(-60 * 60 * 1000) });
  await add(both, { title: "far", date: "2090-01-01" });
  await add(late, { title: "late", date: soon(-60 * 60 * 1000) });
  mails.length = 0;
  await api("GET", "cron/daily", { headers: { authorization: "Bearer cron-secret" } });

  // The summary is the only mail whose subject says so; the rest are the reminders that rang
  const summary = ({ email }) => mails.find((m) => m.to === email && /daily summary/.test(m.subject)).html;
  assert.match(summary(both), /due in the next 24 hours: 1\./);
  assert.match(summary(both), /Overdue reminders: 1\./);
  assert.doesNotMatch(summary(late), /next 24 hours/);
  assert.match(summary(late), /Overdue reminders: 1\./);
  assert.match(summary(none), /no reminders due today/);
  assert.doesNotMatch(summary(none), /Overdue/);
});

test("reminder dates are worded from the current time", () => {
  const now = new Date(2026, 2, 10, 12, 0); // a Tuesday
  const check = (args, before, after = "") => {
    const date = new Date(...args);
    // The time is written the way this computer writes it
    const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    assert.equal(formatDate(date, now), before + time + after);
  };
  check([2026, 2, 9, 9, 0], "Overdue: Mar 9 at ");
  check([2026, 2, 10, 11, 59], "Overdue: Mar 10 at "); // earlier today
  check([2025, 11, 31, 9, 0], "Overdue: Dec 31, 2025 at ");
  check([2026, 2, 10, 18, 30], "Today at ");
  check([2026, 2, 11, 0, 5], "Tomorrow at ");
  check([2026, 2, 16, 9, 0], "Monday, ");
  check([2026, 2, 17, 9, 0], "Mar 17 at ");
});

test("a job stops at its deadline", async () => {
  const user = await newUser();
  await add(user, { title: "Due", date: soon(-1000) });
  assert.equal((await runReminderJob({ userId: user.id, deadline: Date.now() - 1 })).triggered, 0);
});

const remove = ({ token }, id) => api("DELETE", "dashboard/reminders/[id]", { token, params: { id: String(id) } });
const daily = () => api("GET", "cron/daily", { headers: { authorization: "Bearer cron-secret" } });

test("deleting a reminder erases it and its notifications, and only those", async () => {
  const user = await newUser();
  const other = await newUser();
  const gone = await add(user, { title: "gone", date: soon(-1000) });
  const kept = await add(user, { title: "kept", date: soon(-1000) });
  assert.equal(await notifications(user), 2);

  assert.equal((await remove(other, gone._id)).status, 404);
  assert.equal((await remove(user, gone._id)).status, 200);
  assert.equal(await Reminder.findById(gone._id), null);
  assert.equal(await Notification.countDocuments({ reminderId: gone._id }), 0);
  assert.equal(await Notification.countDocuments({ reminderId: kept._id }), 1);
  assert.equal((await remove(user, gone._id)).status, 404);
});

// Items as they were left when deleting only hid them
async function hidden(user) {
  const reminder = await Reminder.create({ userId: user.id, title: "old", date: new Date(), isDeleted: true, notifiedAt: new Date() });
  await Notification.create({ userId: user.id, title: "Reminder", message: "old", reminderId: reminder._id });
  const messages = [{ id: "1", role: "user", text: "old words", timestamp: new Date() }, { id: "2", role: "ai", text: "y", timestamp: new Date() }];
  await ChatSession.create({ userId: user.id, sessionId: `hidden-${user.id}`, title: "old title", messages, isDeleted: true });
  await ChatSession.create({ userId: user.id, sessionId: `normal-${user.id}`, title: "mine", messages });
  return reminder;
}
const everything = async ({ id }) =>
  JSON.stringify([
    await ChatSession.find({ userId: id }).sort({ sessionId: 1 }).lean(),
    await Reminder.find({ userId: id }).lean(),
    await Notification.find({ userId: id }).lean(),
  ]);

test("the daily job erases what was only hidden, and nothing else", async () => {
  const user = await newUser();
  const old = await hidden(user);
  const normal = await add(user, { title: "coming", date: "2090-01-01" });
  const chatBefore = await ChatSession.findOne({ sessionId: `normal-${user.id}` }).lean();

  assert.equal((await daily()).status, 200);
  const chat = await ChatSession.findOne({ sessionId: `hidden-${user.id}` }).lean();
  assert.equal(chat.title, "");
  assert.doesNotMatch(JSON.stringify(chat), /old/);
  assert.equal(chat.messages.length, 1);
  assert.deepEqual(await ChatSession.findOne({ sessionId: `normal-${user.id}` }).lean(), chatBefore);
  assert.equal(await Reminder.findById(old._id), null);
  assert.equal(await Notification.countDocuments({ reminderId: old._id }), 0);
  assert.ok(await Reminder.findById(normal._id));

  const after = await everything(user);
  assert.equal((await daily()).status, 200);
  assert.equal(await everything(user), after);
});

test("a failing cleanup doesn't stop the emails", async () => {
  const user = await newUser();
  await User.updateOne({ _id: user.id }, { "settings.reminderEmails": true });
  const { distinct } = ChatSession;
  ChatSession.distinct = () => Promise.reject(new Error("cleanup broke"));
  mails.length = 0;
  const result = await daily();
  ChatSession.distinct = distinct;
  assert.equal(result.status, 200);
  assert.ok(mails.some((mail) => mail.to === user.email));
});

const cron = (path, secret = "cron-secret") =>
  api("GET", `cron/${path}`, { headers: { authorization: `Bearer ${secret}` } });

/** A user with email and push on. */
async function reachable(extra = {}) {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${Math.random()}`;
  return newUser({
    settings: { reminderEmails: true, push: true },
    pushSubscriptions: [{ endpoint, keys: { p256dh: "p", auth: "a" } }],
    ...extra,
  });
}
const sentTo = ({ email }, title) => mails.filter((mail) => mail.to === email && mail.subject.includes(title));

test("both scheduled routes need the secret", async () => {
  for (const path of ["daily", "reminders"]) {
    assert.equal((await cron(path, "wrong")).status, 401);
    assert.equal((await api("GET", `cron/${path}`)).status, 401);
  }
});

test("two scheduled runs and an open page deliver a reminder once", async () => {
  const user = await reachable();
  await add(user, { title: "onlyonce", date: soon(-1000) });
  mails.length = 0;
  pushes.length = 0;
  await Promise.all([cron("reminders"), cron("reminders"), notifications(user)]);
  assert.equal(await Notification.countDocuments({ userId: user.id }), 1);
  assert.equal(sentTo(user, "onlyonce").length, 1);
  assert.equal(pushes.filter((push) => push.body.includes("onlyonce")).length, 1);
});

test("a reminder more than a day late is only shown in the site", async () => {
  const user = await reachable();
  await add(user, { title: "stale", date: soon(-25 * 60 * 60 * 1000) });
  mails.length = 0;
  pushes.length = 0;
  await cron("reminders");
  assert.equal(await Notification.countDocuments({ userId: user.id }), 1);
  assert.equal(sentTo(user, "stale").length, 0);
  assert.equal(pushes.filter((push) => push.body.includes("stale")).length, 0);
});

test("email and push say when the reminder was due, in the user's time zone", async () => {
  const due = new Date(Date.now() - 10 * 60 * 1000);
  for (const [preferences, timeZone] of [[{ timeZone: "America/New_York" }, "America/New_York"], [{}, "Asia/Kolkata"]]) {
    const user = await reachable({ preferences });
    await add(user, { title: "tenlate", date: due.toISOString() });
    mails.length = 0;
    pushes.length = 0;
    await cron("reminders");
    const time = due.toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).replace(/\s+/g, " ").toLowerCase();
    const expected = dueText(due, timeZone);
    assert.ok(expected.endsWith(time), expected);
    assert.match(sentTo(user, "tenlate")[0].html, new RegExp(expected));
    assert.equal(pushes.find((push) => push.body.startsWith("tenlate")).body, `tenlate\n${expected}`);
  }
});

test("the due time is worded from the day it is sent", () => {
  const now = new Date("2026-03-10T06:00:00Z"); // 11:30 in India
  assert.equal(dueText(new Date("2026-03-10T03:30:00Z"), undefined, now), "Due today at 9:00 am");
  assert.equal(dueText(new Date("2026-03-09T13:00:00Z"), "Asia/Kolkata", now), "Due yesterday at 6:30 pm");
  assert.equal(dueText(new Date("2026-03-03T03:30:00Z"), "Not/AZone", now), "Due on 3 March at 9:00 am");
});
