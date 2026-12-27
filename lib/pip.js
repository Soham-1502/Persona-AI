// Lets any module make Pip say something. PipDock listens.
export const PIP_EVENT = "pip-says";

/** mood: hello, think, cheer, oops, listen or talk. `why` is shown when the user asks. */
export function pipSay(text, { mood = "hello", why = "" } = {}) {
  if (typeof window === "undefined" || !text) return;
  window.dispatchEvent(new CustomEvent(PIP_EVENT, { detail: { text, mood, why } }));
}

/** A graded answer: Pip praises or encourages in the user's coaching style. */
export function pipAnswer(correct, why = "") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PIP_EVENT, { detail: { correct, why, mood: correct ? "cheer" : "oops" } }));
}

export const PIP_ACTIVITY_EVENT = "pip-activity";

/** What Pip is doing for as long as it lasts, like "listen" or "think". Opens no message. */
export function pipActivity(mood = null) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(PIP_ACTIVITY_EVENT, { detail: mood }));
}

export const PROGRESS_EVENT = "progress-changed";

/** Call after practice has been saved, so that XP and streak are read again. */
export function progressChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PROGRESS_EVENT));
}
