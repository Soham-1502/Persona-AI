import assert from "node:assert/strict";
import { test } from "node:test";
import { EXPLANATION_BUDGET, QUIZ_BUDGET, SEPARATOR, explanationParts, quizParts } from "../lib/segmenter.js";

// 150,000 characters without any punctuation. Every word says where it is.
const long = Array.from({ length: 15000 }, (_, i) => `w${String(i).padStart(8, "0")}`).join(" ");
const size = (parts) => parts.join(SEPARATOR).length;
const places = (parts) => parts.join(" ").match(/w\d+/g).map((word) => Number(word.slice(1)));

test("a short transcript stays whole", () => {
  assert.deepEqual(quizParts("Plants make food. They use light."), ["Plants make food. They use light."]);
  assert.deepEqual(explanationParts("Plants make food.", "light"), ["Plants make food."]);
});

test("the quiz reads from the whole of a long video, within its budget", () => {
  const parts = quizParts(long);
  assert.equal(parts.length, 8);
  assert.ok(size(parts) <= QUIZ_BUDGET);
  parts.forEach((part, i) => {
    assert.ok(Math.abs(places([part])[0] - i * (15000 / 8)) <= 1, `part ${i} starts its stretch`);
    assert.match(part, /^w\d{8}( w\d{8})*$/); // cut at spaces
  });
});

test("the explanation check reads up to the very end, within its budget", () => {
  const parts = explanationParts(long, "nothing that is in the video");
  assert.ok(size(parts) <= EXPLANATION_BUDGET);
  assert.equal(places(parts)[0], 0);
  assert.equal(places(parts).at(-1), 14999);
});

test("the passage the explanation talks about is chosen, once and in order", () => {
  const passage = " mitochondria release energy from glucose ";
  const text = long.slice(0, 101000) + passage + long.slice(101000);
  const parts = explanationParts(text, "The mitochondria release the energy in glucose");
  assert.equal(parts.filter((part) => part.includes("mitochondria release")).length, 1);
  assert.ok(size(parts) <= EXPLANATION_BUDGET);
  const at = places(parts);
  assert.deepEqual(at, [...new Set(at)].sort((a, b) => a - b));
});

test("text without spaces is cut by length", () => {
  const parts = quizParts("x".repeat(100000));
  assert.equal(parts.length, 8);
  assert.ok(size(parts) <= QUIZ_BUDGET && size(parts) > QUIZ_BUDGET * 0.9);
  assert.ok(size(explanationParts("x".repeat(100000), "x")) <= EXPLANATION_BUDGET);
});
