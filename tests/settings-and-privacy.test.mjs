import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { api, db, load, mails, model, newUser, setMailError, User } from "./helpers/app.mjs";

const PageView = await model("PageView");
const Feedback = await model("Feedback");
const setting = ({ token }, body) => api("PATCH", "settings", { token, body });

test("nothing public or sent by mail is on until the user turns it on", async () => {
  const { settings } = await api("GET", "settings", await newUser());
  assert.deepEqual(settings, {
    reminderEmails: false, accountEmails: true, push: false, publicProfile: false, analytics: false,
  });
});

test("only known settings can be changed", async () => {
  const user = await newUser();
  for (const body of [{ isActive: false }, { analytics: "yes" }, {}]) assert.equal((await setting(user, body)).status, 400);
  assert.equal((await setting(user, { analytics: true })).settings.analytics, true);
});

test("page counts need permission and don't say who it was", async () => {
  const user = await newUser();
  const visit = () => api("POST", "analytics", { token: user.token, body: { path: "/micro-learning/video/x" } });
  await visit();
  assert.equal(await PageView.countDocuments(), 0);
  await setting(user, { analytics: true });
  await visit();
  const view = await PageView.findOne().lean();
  assert.equal(view.count, 1);
  assert.ok(!JSON.stringify(view).includes(String(user.id)));
});

test("push messages can only go to the browsers' own push services", async () => {
  const { isPushEndpoint } = await load("lib/push.js");
  assert.ok(isPushEndpoint("https://fcm.googleapis.com/fcm/send/1"));
  for (const url of ["http://fcm.googleapis.com/x", "https://169.254.169.254/", "https://fcm.googleapis.com.evil.com/"]) {
    assert.ok(!isPushEndpoint(url), url);
  }
});

test("account emails follow their switch", async () => {
  const user = await newUser();
  const rename = (firstName) => api("PUT", "auth/profile", { token: user.token, body: { firstName } });
  mails.length = 0;
  await rename("First");
  await setting(user, { accountEmails: false });
  await rename("Second");
  assert.equal(mails.length, 1);
});

test("feedback is saved even if the email fails, and guests can't flood it", async () => {
  const send = (extra = {}, options = {}) =>
    api("POST", "feedback", {
      body: { name: "G", email: "guest@example.com", subject: "s", message: "<i>m</i>", ...extra },
      headers: { "x-forwarded-for": "1.2.3.4" },
      ...options,
    });
  assert.equal((await send({ email: "a@b.c, other@example.com" })).status, 400);
  setMailError("down");
  assert.equal((await send()).status, 200);
  setMailError(null);
  assert.equal(await Feedback.countDocuments(), 1);
  assert.deepEqual([(await send()).status, (await send()).status, (await send()).status, (await send()).status], [200, 200, 200, 429]);
  assert.ok(!mails.at(-1).html.includes("<i>"));
});

test("deleting an account needs proof, removes everything, and leaves others alone", async () => {
  const user = await newUser();
  const other = await newUser();
  for (const { token } of [user, other]) {
    await api("POST", "dashboard/reminders", { token, body: { title: "R", date: "2020-01-01" } });
    await api("GET", "notifications", { token });
    await api("POST", "micro-learning/notes", { token, body: { videoId: "abcdefghijk", clientId: "1", seconds: 1, text: "n" } });
    await api("POST", "mentor/history", { token, body: { sessionId: token.slice(-20), messages: [{ role: "user", text: "x" }] } });
    await api("POST", "feedback", { token, body: { subject: "s", message: "m" } });
  }
  // Every document in the whole database that mentions the user
  const traces = async ({ id }) => {
    let count = 0;
    for (const { name } of await db.listCollections().toArray()) {
      const documents = await db.collection(name).find().toArray();
      count += documents.filter((document) => JSON.stringify(document).includes(String(id))).length;
    }
    return count;
  };
  const othersData = await traces(other);
  assert.ok(othersData >= 6);

  const remove = (body) => api("DELETE", "auth/account", { token: user.token, body });
  assert.equal((await remove({ email: user.email })).status, 400);
  assert.equal((await remove({ email: user.email, password: "wrong" })).status, 400);
  assert.equal((await remove({ email: other.email, password: "original1" })).status, 400);
  assert.ok(await User.findById(user.id));

  assert.equal((await remove({ email: user.email, password: "original1" })).status, 200);
  assert.equal(await traces(user), 0);
  assert.equal(await traces(other), othersData);
});

test("account deletion knows every model that belongs to a user", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const route = read("app/api/auth/account/route.js");
  for (const file of readdirSync(new URL("../models", import.meta.url))) {
    if (!/^\s*userId:/m.test(read(`models/${file}`))) continue;
    assert.ok(route.includes(`@/models/${file.replace(".js", "")}"`), `${file} is missing in app/api/auth/account/route.js`);
  }
});
