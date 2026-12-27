import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./helpers/app.mjs";

const { createAnswerClock } = await load("lib/use-answer-clock.js");
const { createAnswerMic } = await load("lib/answer-mic.js");

const clockAt = () => {
  let time = 0;
  return { clock: createAnswerClock(30, () => time), pass: (ms) => (time += ms) };
};

test("the clock stands still while paused and goes on from there", () => {
  const { clock, pass } = clockAt();
  assert.equal(clock.secondsLeft(), 30);
  pass(5_000);
  assert.equal(clock.secondsLeft(), 30, "not started yet");
  clock.start();
  pass(12_000);
  clock.pause();
  pass(60_000);
  assert.equal(clock.secondsLeft(), 18);
  clock.start();
  clock.start(); // a second start changes nothing
  pass(3_000);
  assert.equal(clock.secondsLeft(), 15);
  clock.reset();
  assert.equal(clock.secondsLeft(), 30, "a new question");
  assert.equal(clock.running, false);
});

test("many quick clicks give no free time", () => {
  const { clock, pass } = clockAt();
  for (let i = 0; i < 100; i++) {
    clock.start();
    pass(200);
    clock.pause();
    pass(50);
  }
  assert.equal(clock.secondsLeft(), 10);
});

test("the time runs out only once per question", () => {
  const { clock, pass } = clockAt();
  clock.start();
  pass(29_999);
  assert.equal(clock.takeExpiry(), false);
  pass(5_000);
  assert.equal(clock.secondsLeft(), 0);
  assert.equal(clock.takeExpiry(), true);
  assert.equal(clock.takeExpiry(), false);
  clock.pause();
  clock.start();
  assert.equal(clock.running, false, "nothing is left to count");
  clock.reset();
  assert.equal(clock.takeExpiry(), false);
});

/** A stand-in for the browser's speech recognition, driven by the test. */
function setUp() {
  const { clock, pass } = clockAt();
  const runs = [];
  class Recognition {
    constructor() {
      runs.push(this);
      this.results = [];
      this.starts = 0;
    }
    start() {
      this.starts++;
      this.results = [];
    }
    stop() {
      this.stopped = true;
    }
    abort() {
      this.aborted = true;
    }
    say(transcript, isFinal = true) {
      if (this.results.at(-1)?.isFinal === false) this.results.pop();
      this.results.push({ 0: { transcript, confidence: 0 }, length: 1, isFinal });
      this.onresult({ resultIndex: this.results.length - 1, results: this.results });
    }
  }
  const seen = { words: "", listening: false, paused: false, submitted: [], timedOut: [], errors: [] };
  const mic = createAnswerMic({
    Recognition: () => Recognition,
    clock,
    on: {
      words: (text) => (seen.words = text),
      listening: (value) => (seen.listening = value),
      paused: (value) => (seen.paused = value),
      error: (error) => seen.errors.push(error),
      submit: (text) => seen.submitted.push(text),
      timeUp: (text) => seen.timedOut.push(text),
    },
  });
  return { mic, clock, pass, runs, seen };
}

test("words from before a pause are kept, with those still grey when it was stopped", () => {
  const { mic, clock, pass, runs, seen } = setUp();
  mic.start();
  pass(4_000);
  assert.equal(clock.secondsLeft(), 30, "waiting for permission costs nothing");
  runs[0].onstart();
  runs[0].say("Rome");
  runs[0].say("is the", false);
  pass(12_000);
  mic.stop();
  assert.equal(seen.paused, true);
  runs[0].say("is the capital", false); // still arrives after stopping
  runs[0].onend();
  assert.equal(seen.words, "Rome is the capital");
  assert.deepEqual(seen.submitted, []);

  pass(5_000);
  mic.start();
  runs[1].onstart();
  assert.equal(clock.secondsLeft(), 18);
  runs[1].say("of Italy");
  assert.equal(seen.words, "Rome is the capital of Italy");
  runs[1].onend(); // the browser ends by itself
  assert.deepEqual(seen.submitted, ["Rome is the capital of Italy"]);
  assert.equal(clock.running, false);
  mic.stop();
});

test("when the browser ends with nothing new, it listens again", () => {
  const { mic, clock, pass, runs, seen } = setUp();
  mic.start();
  runs[0].onstart();
  runs[0].say("Paris");
  mic.stop();
  runs[0].onend();
  mic.start();
  runs[1].onstart();
  pass(2_000);
  runs[1].onend();
  assert.equal(runs[1].starts, 2);
  assert.deepEqual(seen.submitted, []);
  assert.equal(clock.running, true);
  mic.drop();
});

test("resuming before the last recognition has ended waits for it", () => {
  const { mic, runs, seen } = setUp();
  mic.start();
  runs[0].onstart();
  mic.stop();
  mic.start();
  assert.equal(runs.length, 1);
  runs[0].say("late words");
  runs[0].onend();
  assert.equal(runs.length, 2);
  assert.equal(seen.words, "late words");
  mic.drop();
});

test("a microphone error pauses the clock", () => {
  const { mic, clock, pass, runs, seen } = setUp();
  mic.start();
  runs[0].onstart();
  pass(5_000);
  runs[0].onerror({ error: "audio-capture" });
  runs[0].onend();
  pass(20_000);
  assert.equal(clock.secondsLeft(), 25);
  assert.deepEqual(seen.errors, ["audio-capture"]);
  assert.equal(seen.paused, true);
  assert.equal(seen.listening, false);
});

test("at zero what was said is handed over once, and a new question starts at 30", () => {
  const { mic, clock, pass, runs, seen } = setUp();
  mic.start();
  runs[0].onstart();
  runs[0].say("almost", false);
  pass(30_000);
  mic.stop(); // the click comes just as the time runs out
  runs[0].onend();
  mic.start();
  assert.deepEqual(seen.timedOut, ["almost"]);
  assert.deepEqual(seen.submitted, []);
  assert.equal(runs.length, 1);
  mic.reset();
  assert.equal(clock.secondsLeft(), 30);
  assert.equal(seen.words, "");
});
