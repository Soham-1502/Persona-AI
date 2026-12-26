import assert from "node:assert/strict";
import { test } from "node:test";
import { api, load, mails, model, newUser, together, User } from "./helpers/app.mjs";

const Reminder = await model("reminder.model");
const Notification = await model("notification.model");
const { runReminderJob } = await load("services/reminders/ReminderRunner.js");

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

test("a job stops at its deadline", async () => {
  const user = await newUser();
  await add(user, { title: "Due", date: soon(-1000) });
  assert.equal((await runReminderJob({ userId: user.id, deadline: Date.now() - 1 })).triggered, 0);
});
