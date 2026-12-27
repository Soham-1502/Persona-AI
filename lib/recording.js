// The speaking round's rules that need no browser.

export const MAX_TEXT = 10000; // characters, the same as the server accepts
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // Vercel refuses requests over 4.5 MB
export const MAX_RECORDING_SECONDS = 600;

/** `added` after `before`, with a space between them. */
export function join(before, added) {
  const extra = added.trim();
  if (!extra) return before;
  return before && !/\s$/.test(before) ? `${before} ${extra}` : before + extra;
}

/**
 * The text after a recording. `transcript` is null when the transcription failed; the live draft
 * then stands in. An empty transcript changes nothing.
 */
export const afterRecording = (before, transcript, draft) => join(before, transcript ?? draft);

/**
 * The text after "Try again" worked. `kept` holds the text before that recording, and what was shown
 * when it failed. Anything the user changed since then stays.
 */
export function afterRetry(current, kept, transcript) {
  if (!transcript.trim()) return current;
  return join(current === kept.shown ? kept.before : current, transcript);
}

/** The file type and name for what the browser recorded. */
export function audioFileFor(mimeType) {
  const type = String(mimeType).split(";")[0];
  const extension = ["mp4", "ogg"].find((name) => type.endsWith(name)) ?? "webm";
  return { type: `audio/${extension}`, name: `recording.${extension}` };
}

export function transcriptionError(status, message) {
  if (status === 429 && message) return message;
  if (status === 413) return "This recording is too long.";
  return "Your recording could not be turned into text.";
}

export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
