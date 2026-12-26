import assert from "node:assert/strict";
import { test } from "node:test";
import { api, load, logs, model, newUser, setAiReply, User } from "./helpers/app.mjs";

const Reminder = await model("reminder.model");
const { safeError } = await load("lib/safe-error.js");
const { route } = await load("lib/api.js");
const logged = () => logs.join("\n");

// What the Groq library throws: the whole reply is in the message and on the error
function groqError(status, code, message, extra = {}) {
  const body = { error: { message, code, ...extra } };
  return Object.assign(new Error(`${status} ${JSON.stringify(body)}`), { status, headers: {}, error: body });
}

test("chats and reminder titles stay out of the logs", async () => {
  const user = await newUser();
  const body = { sessionId: "logs", messages: [{ role: "user", text: "pangolinchat" }] };
  await api("POST", "mentor/history", { token: user.token, body });
  await api("DELETE", "mentor/history", { token: user.token, query: "?sessionId=logs" });

  const date = new Date(Date.now() - 1000).toISOString();
  const { data } = await api("POST", "dashboard/reminders", { token: user.token, body: { title: "axolotltitle", date } });
  await api("GET", "notifications", { token: user.token });
  const params = { id: data._id };
  await api("PATCH", "dashboard/reminders/[id]", { token: user.token, params, body: { date: "2090-01-01" } });
  await api("DELETE", "dashboard/reminders/[id]", { token: user.token, params });
  assert.doesNotMatch(logged(), /pangolinchat|axolotltitle/);
});

test("database errors are logged without their values", async () => {
  const user = await newUser();
  const duplicate = () => User.create({ username: "other", email: user.email, password: "original1", firstName: "A", lastName: "B" });
  const invalid = () => Reminder.create({ userId: user.id, title: "t", date: "narwhaldate" });
  for (const work of [duplicate, invalid]) {
    logs.length = 0;
    const answer = await route(work)(new Request("http://test/api/x"));
    assert.equal(answer.status, 500);
    assert.doesNotMatch(logged(), /narwhaldate|@example\.com/);
    assert.match(logged(), /fields: (email|date)/);
  }
});

test("other errors keep their message, without email addresses", () => {
  assert.match(safeError(new Error("535 bad password for someone@example.com")), /535 bad password for \[email\]/);
  assert.doesNotMatch(safeError(new SyntaxError('Unexpected token, "my secret" is not JSON')), /secret/);
});

test("AI errors are logged without the rejected reply, and the waiting time is still read", async () => {
  const user = await newUser();
  logs.length = 0;
  setAiReply(groqError(400, "json_validate_failed", "Failed to generate JSON", { failed_generation: "okapireply" }));
  const messages = [{ role: "user", text: "hello" }];
  assert.equal((await api("POST", "mentor", { token: user.token, body: { messages } })).status, 500);
  assert.match(logged(), /json_validate_failed Failed to generate JSON/);
  await api("POST", "inquizzo/ask", { token: user.token, body: {} });

  logs.length = 0;
  setAiReply(groqError(429, "rate_limit_exceeded", "Rate limit reached. Please try again in 2m5s.", { failed_generation: "okapireply" }));
  await api("POST", "mentor", { token: user.token, body: { messages } });
  assert.match(logged(), /rate limited for 125 seconds/);
  assert.doesNotMatch(logged(), /okapireply/);
});
