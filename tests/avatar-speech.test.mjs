import test from "node:test";
import assert from "node:assert/strict";
import { avatarSpeech, loudness, mouthShapes } from "../lib/avatar-speech.js";

const at = (text, char) => mouthShapes(text).shapes.find((shape) => shape.char === char).shape;

/** Runs `work` with a clock that only moves when told to. */
function withClock(work) {
  const real = performance.now;
  let time = 1000;
  performance.now = () => time;
  try {
    work((seconds) => { time += seconds * 1000; });
  } finally {
    performance.now = real;
    avatarSpeech.stop();
  }
}

test("letters become the right mouth shapes", () => {
  assert.equal(at("mama", 0).press, 1, "lips closed for m");
  assert.equal(at("mama", 1).open, 1, "mouth open for a");
  assert.equal(at("food", 1).round, 1, "round lips for oo");
  assert.equal(at("five", 0).teeth, 1, "teeth on the lip for f");
  assert.equal(at("Hi. Yes", 2).open, 0, "mouth closed at the end of a sentence");
});

test("empty text, emoji and other alphabets don't break it", () => {
  for (const text of ["", "🙂🙂", "नमस्ते", undefined]) {
    withClock((wait) => {
      avatarSpeech.startText(text);
      wait(1);
      avatarSpeech.word(1);
      const mouth = avatarSpeech.sample({});
      assert.ok(Object.values(mouth).every(Number.isFinite));
    });
  }
});

test("the mouth follows the words of the voice and closes when it stops", () => {
  withClock((wait) => {
    const text = "mmmmmmmmmm aaaaaaaaaa";
    avatarSpeech.startText(text);
    assert.equal(avatarSpeech.sample({}).press, 1);
    wait(0.2);
    avatarSpeech.word(11); // the voice is faster than expected
    assert.equal(avatarSpeech.sample({}).open, 1);
    avatarSpeech.stop();
    assert.deepEqual(avatarSpeech.sample({}), { open: 0, wide: 0, round: 0, press: 0, teeth: 0 });
  });
});

test("the mouth keeps moving when the voice is slower than expected", () => {
  withClock((wait) => {
    avatarSpeech.startText("This is a sentence that a slow voice needs a long time for.");
    wait(30);
    const seen = new Set();
    for (let i = 0; i < 40; i++) {
      wait(0.05);
      seen.add(avatarSpeech.sample({}).open);
    }
    assert.ok(seen.size > 3);
  });
});

test("loud parts of a sound open the mouth and silence closes it", () => {
  const rate = 6000;
  const samples = Float32Array.from({ length: rate }, (_, i) => (i < rate / 2 ? 0 : Math.sin(i) * 0.4));
  const steps = loudness(samples, rate);
  assert.equal(steps.length, 60);
  assert.equal(steps[10], 0);
  assert.ok(steps[45] > 0.9 && steps[45] <= 1);
});
