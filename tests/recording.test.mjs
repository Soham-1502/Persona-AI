import assert from "node:assert/strict";
import { test } from "node:test";
import {
  afterRecording,
  afterRetry,
  audioFileFor,
  clock,
  join,
  transcriptionError,
} from "../lib/recording.js";

test("two recordings keep both texts", () => {
  const first = afterRecording("", " Plants make food. ", "");
  const second = afterRecording(first, "They use light.", "they use lite");
  assert.equal(second, "Plants make food. They use light.");
  assert.equal(join("typed\n", "more"), "typed\nmore");
});

test("a failed transcription keeps the text and the live draft", () => {
  assert.equal(afterRecording("Typed before.", null, "heard live"), "Typed before. heard live");
  assert.equal(afterRecording("Typed before.", null, ""), "Typed before.");
});

test("an empty transcription changes nothing", () => {
  assert.equal(afterRecording("Typed before.", "  ", "noise"), "Typed before.");
  assert.equal(afterRetry("Typed. noise", { before: "Typed.", shown: "Typed. noise" }, ""), "Typed. noise");
});

test("trying again replaces the live draft, but never what the user changed since", () => {
  const kept = { before: "Typed.", shown: "Typed. heard lite" };
  assert.equal(afterRetry(kept.shown, kept, "Heard light."), "Typed. Heard light.");
  assert.equal(afterRetry("Typed. heard light, edited", kept, "Heard light."), "Typed. heard light, edited Heard light.");
});

test("the file is named after what was really recorded", () => {
  assert.deepEqual(audioFileFor("audio/webm;codecs=opus"), { type: "audio/webm", name: "recording.webm" });
  assert.deepEqual(audioFileFor("audio/mp4"), { type: "audio/mp4", name: "recording.mp4" });
  assert.deepEqual(audioFileFor("audio/ogg; codecs=opus"), { type: "audio/ogg", name: "recording.ogg" });
  assert.equal(audioFileFor("").name, "recording.webm");
});

test("messages for failures, and the elapsed time", () => {
  assert.equal(transcriptionError(429, "Too many requests."), "Too many requests.");
  assert.equal(transcriptionError(413), "This recording is too long.");
  assert.equal(transcriptionError(500, "Something went wrong."), "Your recording could not be turned into text.");
  assert.equal(transcriptionError(undefined), "Your recording could not be turned into text.");
  assert.equal(clock(600), "10:00");
  assert.equal(clock(65), "1:05");
});
