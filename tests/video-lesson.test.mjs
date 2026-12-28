import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./helpers/app.mjs";

const { aboutParts, around, clock, resumeFrom } = await load("lib/video-lesson.js");

test("a video is gone on with only where it was really left", () => {
  const session = (state) => ({ quizState: { stage: "video", videoId: "abc", progress: 42, ...state } });
  assert.equal(resumeFrom(session(), "abc", 100), 42);
  assert.equal(resumeFrom(session({ progress: 10 }), "abc", 100), 10);
  assert.equal(resumeFrom(session({ progress: 9 }), "abc", 100), 0);
  assert.equal(resumeFrom(session({ progress: 96 }), "abc", 100), 0);
  assert.equal(resumeFrom(session(), "other", 100), 0);
  assert.equal(resumeFrom(session({ stage: "quiz" }), "abc", 100), 0);
  assert.equal(resumeFrom(null, "abc", 100), 0);
  assert.equal(resumeFrom(session(), "abc", 0), 0);
});

test("five lessons are shown around the current one", () => {
  assert.deepEqual(around(20, 10), { start: 8, end: 13 });
  assert.deepEqual(around(20, 0), { start: 0, end: 5 });
  assert.deepEqual(around(20, 19), { start: 15, end: 20 });
  assert.deepEqual(around(3, 2), { start: 0, end: 3 });
});

test("a description is split into text, web links and times", () => {
  assert.deepEqual(aboutParts("See https://a.example/x?t=1:20. At 1:20 and 1:02:03!"), [
    { text: "See " },
    { link: "https://a.example/x?t=1:20" },
    { text: ". At " },
    { time: "1:20", seconds: 80 },
    { text: " and " },
    { time: "1:02:03", seconds: 3723 },
    { text: "!" },
  ]);
  const unsafe = "javascript:alert(1) data:text/html,x <img src=x> ratio 16:9 v2.10:00";
  assert.deepEqual(aboutParts(unsafe), [{ text: unsafe }]);
  assert.deepEqual(aboutParts(""), []);
});

test("seconds are shown as a clock time", () => {
  assert.deepEqual([0, 42.9, 125, 3723].map(clock), ["0:00", "0:42", "2:05", "1:02:03"]);
});
