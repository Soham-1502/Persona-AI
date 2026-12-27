import assert from "node:assert/strict";
import { test } from "node:test";
import { aiRequests, api, newUser, setAiReply } from "./helpers/app.mjs";
import { SAFETY_RULES } from "../lib/crisis-help.js";

test("the safety rules are in the mentor's request for every tone, after everything else", async () => {
  setAiReply("I'm here.");
  for (const style of [undefined, "gentle", "direct", "playful"]) {
    const { token } = await newUser({ preferences: { style } });
    const body = { messages: [{ role: "user", text: "Hello" }] };
    assert.equal((await api("POST", "mentor", { token, body })).status, 200);
    const [system] = JSON.parse(aiRequests.at(-1)).messages;
    assert.equal(system.role, "system");
    assert.ok(system.content.endsWith(SAFETY_RULES), `tone ${style}`);
    if (style) assert.match(system.content, new RegExp(`prefers.*${style}`));
  }
  for (const part of ["112", "14416", "findahelpline.com", "before all other rules"]) assert.ok(SAFETY_RULES.includes(part));
});
