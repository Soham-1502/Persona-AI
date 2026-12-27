// The choice of a voice, and speaking with a pretend browser. Needs no database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseVoice, speak, stopSpeaking, voicesFor } from "../lib/speak.js";

const voice = (name, lang = "en-US", localService = true) => ({ name, lang, localService });
const david = voice("Microsoft David");
const zira = voice("Microsoft Zira");
const french = voice("Amélie", "fr-FR");
const plain = voice("English (America)", "en_US");
const names = (voices, options) => chooseVoice(voices, options).voice?.name ?? null;

test("the user's own choice comes first", () => {
  assert.equal(names([david, zira], { name: "Microsoft Zira", gender: "male" }), zira.name);
  assert.equal(names([david, french], { name: french.name }), french.name);
  assert.equal(names([david, zira], { name: "Gone", gender: "female" }), zira.name);
});

test("each mentor gets a voice that fits", () => {
  assert.deepEqual(chooseVoice([french, zira, david], { gender: "male" }), { voice: david, pitch: 1 });
  assert.deepEqual(chooseVoice([french, david, zira], { gender: "female" }), { voice: zira, pitch: 1 });
  assert.equal(names([voice("Google UK English Female"), voice("Google UK English Male")], { gender: "male" }), "Google UK English Male");
  assert.deepEqual(voicesFor([david, zira, french], "female"), [zira]);
});

test("with only unknown voices any English one is used, a little higher for the female mentor", () => {
  assert.deepEqual(chooseVoice([french, plain], { gender: "female" }), { voice: plain, pitch: 1.15 });
  assert.deepEqual(chooseVoice([french, plain], { gender: "male" }), { voice: plain, pitch: 1 });
  assert.deepEqual(voicesFor([french, plain], "female"), [plain]);
});

test("without an English voice, or any voice, the browser uses its own", () => {
  assert.equal(names([french], { gender: "male" }), null);
  assert.equal(names([]), null);
  assert.deepEqual(voicesFor([], "male"), []);
});

test("a voice on the device comes before an online one", () => {
  const online = voice("Microsoft Aria Online (Natural)", "en-US", false);
  assert.equal(names([online, zira], { gender: "female" }), zira.name);
  assert.equal(names([online, plain]), plain.name);
  assert.equal(names([online]), online.name);
});

/** A browser whose voices and events are moved by hand. */
function pretendBrowser(voices = [david]) {
  const spoken = [];
  const listeners = new Set();
  const synth = {
    voices,
    cancelled: 0,
    speaking: true,
    pending: false,
    getVoices: () => synth.voices,
    speak: (utterance) => spoken.push(utterance),
    cancel: () => { synth.cancelled++; },
    addEventListener: (_, listener) => listeners.add(listener),
    removeEventListener: (_, listener) => listeners.delete(listener),
  };
  globalThis.window = {
    speechSynthesis: synth,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
  };
  return { spoken, synth, arrive: (list) => { synth.voices = list; [...listeners].forEach((listener) => listener()); } };
}

test("only the newest speech counts, and stopping ends it", () => {
  const { spoken, synth } = pretendBrowser();
  const heard = [];
  const events = (label) => ({ onStart: () => heard.push(`${label} start`), onEnd: () => heard.push(`${label} end`) });
  speak("one", events("one"));
  speak("two", events("two"));
  spoken[0].onstart();
  spoken[0].onend(); // the cancelled voice reports late
  spoken[1].onstart();
  spoken[1].onend();
  speak("three", events("three"));
  const before = synth.cancelled;
  stopSpeaking();
  spoken[2].onend();
  assert.deepEqual(heard, ["two start", "two end"]);
  assert.equal(synth.cancelled, before + 1);
});

test("speaking waits for the list of voices, unless it was stopped meanwhile", () => {
  const { spoken, arrive } = pretendBrowser([]);
  speak("hello", { gender: "female" });
  assert.equal(spoken.length, 0);
  arrive([david, zira]);
  assert.equal(spoken[0].voice, zira);
  stopSpeaking();

  const later = pretendBrowser([]);
  speak("hello");
  stopSpeaking();
  later.arrive([david]);
  assert.equal(later.spoken.length, 0);
});

test("without speech support nothing happens", () => {
  globalThis.window = {};
  assert.doesNotThrow(() => { speak("hello"); stopSpeaking(); });
  delete globalThis.window;
});
