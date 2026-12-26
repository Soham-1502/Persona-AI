import assert from "node:assert/strict";
import { test } from "node:test";
import { api, load, mails, model, newUser, together, User } from "./helpers/app.mjs";

const Reminder = await model("reminder.model");
const Notification = await model("notification.model");
const { runReminderJob } = await load("services/reminders/ReminderRunner.js");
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
