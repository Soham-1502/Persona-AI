// Reads text aloud with the voices of the browser, for the quiz pages and the mentor.
// Only the newest speech counts: starting another one or calling stopSpeaking() ends it.
import { useSyncExternalStore } from "react";

export const canSpeak = () =>
    typeof window !== "undefined" && "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";

// False while the server builds the page, so the page it sends matches the first one in the browser
export const useCanSpeak = () => useSyncExternalStore(() => () => {}, canSpeak, () => false);

// Browsers don't say if a voice is female or male, so it has to be read from the name
const NAMES = {
    female: /\b(female|zira|heera|aria|jenny|sara|sarah|helena|catherine|linda|susan|hazel|libby|sonia|natasha|michelle|samantha|karen|moira|tessa|victoria|fiona|veena)\b/i,
    male: /\b(male|david|mark|james|guy|christopher|george|oliver|harry|stefan|danny|marcus|ravi|prabhat|ryan|william|thomas|eric|brian|andrew|daniel|alex|fred|arthur|aaron|gordon|rishi)\b/i,
};

const isEnglish = (voice) => /^en([-_]|$)/i.test(voice.lang);

/** Voices stored on the device come first, because Chrome can cut off long texts with online voices. */
const rank = (voice) => (voice.localService ? 0 : 2) + (/natural|neural/i.test(voice.name) ? 0 : 1);
const best = (voices) => [...voices].sort((a, b) => rank(a) - rank(b))[0] ?? null;

/** The English voices that sound like `gender`, or all English voices when none can be told apart. */
export function voicesFor(voices, gender) {
    const english = voices.filter(isEnglish).sort((a, b) => rank(a) - rank(b));
    const matching = english.filter((voice) => NAMES[gender]?.test(voice.name));
    return matching.length ? matching : english;
}

/**
 * The user's own choice, then an English voice that fits `gender`, then any English voice.
 * Without a voice (`null`) the browser uses its own.
 */
export function chooseVoice(voices, { name, gender } = {}) {
    const chosen = name && voices.find((voice) => voice.name === name);
    if (chosen) return { voice: chosen, pitch: 1 };
    const voice = best(voicesFor(voices, gender));
    // Raised a little when the female mentor has no voice that is recognisably female
    const pitch = gender === "female" && !(voice && NAMES.female.test(voice.name)) ? 1.15 : 1;
    return { voice, pitch };
}

const WAIT_FOR_VOICES_MS = 1500;
let newest = 0; // the number of the speech that counts
let utterance = null; // kept here, because Chrome drops the events of an utterance nothing points to
let watch = null;

/** Calls `callback` with the voices now and whenever the list changes. Returns how to stop that. */
export function watchVoices(callback) {
    if (!canSpeak()) return () => {};
    const synth = window.speechSynthesis;
    const update = () => callback(synth.getVoices());
    update();
    synth.addEventListener?.("voiceschanged", update);
    return () => synth.removeEventListener?.("voiceschanged", update);
}

// The list of voices can arrive a moment after the page
function whenVoicesArrive(run) {
    const synth = window.speechSynthesis;
    if (synth.getVoices().length) return run();
    let done = false;
    const once = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        synth.removeEventListener?.("voiceschanged", once);
        run();
    };
    const timer = setTimeout(once, WAIT_FOR_VOICES_MS);
    synth.addEventListener?.("voiceschanged", once);
}

export function stopSpeaking() {
    newest++;
    utterance = null;
    clearInterval(watch);
    if (canSpeak()) window.speechSynthesis.cancel();
}

let leaveListener = false;

/**
 * Says `text`. `onStart` is called when the voice begins, `onWord` with the letter it has reached,
 * and `onEnd` when it finishes by itself or fails. A speech that was stopped or replaced calls nothing more.
 */
export function speak(text, { gender, name, rate = 1, onStart, onWord, onEnd } = {}) {
    stopSpeaking();
    if (!canSpeak() || !text) return;
    if (!leaveListener) {
        window.addEventListener?.("pagehide", stopSpeaking);
        leaveListener = true;
    }
    const id = newest;
    whenVoicesArrive(() => {
        if (id !== newest) return;
        const synth = window.speechSynthesis;
        const { voice, pitch } = chooseVoice(synth.getVoices(), { gender, name });
        const next = new window.SpeechSynthesisUtterance(text);
        if (voice) next.voice = voice;
        next.lang = voice?.lang ?? "en-US";
        next.pitch = pitch;
        next.rate = rate;

        const finish = () => {
            if (id !== newest) return;
            newest++;
            utterance = null;
            clearInterval(watch);
            onEnd?.();
        };
        next.onstart = () => {
            if (id !== newest) return;
            onStart?.();
            // Some browsers never report the end
            watch = setInterval(() => {
                if (!synth.speaking && !synth.pending) finish();
            }, 1000);
        };
        next.onboundary = (event) => {
            if (id === newest) onWord?.(event.charIndex);
        };
        next.onend = finish;
        next.onerror = finish;
        utterance = next;
        synth.speak(utterance);
    });
}
