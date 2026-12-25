import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { aiRequests, api, load, newUser, setAiReply, together } from "./helpers/app.mjs";

// Routes that work without a login. Everything else must refuse guests.
const FOR_GUESTS = [
  "auth/forgot-password", "auth/google", "auth/login", "auth/register", "auth/verify-reset-otp", "feedback",
];

test("every other route refuses guests and bad logins", async () => {
  const routes = readdirSync(new URL("../app/api", import.meta.url), { recursive: true })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => file.endsWith("/route.js"))
    .map((file) => file.replace("/route.js", ""))
    .filter((path) => !FOR_GUESTS.includes(path));
  assert.ok(routes.length > 25);

  for (const path of routes) {
    const methods = Object.keys(await load(`app/api/${path}/route.js`)).filter((name) => /^[A-Z]+$/.test(name));
    for (const method of methods) {
      for (const token of [undefined, "rubbish"]) {
        const { status } = await api(method, path, { token, params: { id: "a".repeat(24) } });
        assert.equal(status, 401, `${method} ${path} answered ${status}`);
      }
    }
  }
  assert.equal(aiRequests.length, 0);
});

test("a user's limit holds under many requests at once and doesn't affect others", async () => {
  const { takeSlot } = await load("lib/api.js");
  const taken = await together(40, () => takeSlot("someone", 7, 60));
  assert.equal(taken.filter(Boolean).length, 7);
  assert.ok(await takeSlot("someone else", 7, 60));
});

test("an unexpected error shows no details", async () => {
  const { token } = await newUser();
  setAiReply("not json");
  const answer = await api("POST", "confidence-coach/ideal-answer", {
    token,
    body: { question: "q", scenarioType: "Job Interview" },
  });
  assert.equal(answer.status, 500);
  assert.equal(answer.message, "Something went wrong. Please try again.");
});
