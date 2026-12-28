/** Seconds as a clock time: 0:42, 12:05, 1:02:03. */
export function clock(seconds) {
  const whole = Math.max(0, Math.floor(seconds || 0));
  const two = (value) => String(value).padStart(2, "0");
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  return hours ? `${hours}:${two(minutes)}:${two(whole % 60)}` : `${minutes}:${two(whole % 60)}`;
}

/**
 * Where to go on with a video, from the saved lesson. 0 means the beginning: there is nothing
 * saved for it, or it was hardly begun or nearly over.
 */
export function resumeFrom(session, videoId, duration) {
  const state = session?.quizState;
  if (state?.stage !== "video" || state.videoId !== videoId) return 0;
  const at = Number(state.progress);
  return at >= 10 && at <= duration * 0.95 ? at : 0;
}

/** The part of the list to show around the lesson at `index`: `size` of them, or all there are. */
export function around(length, index, size = 5) {
  const start = Math.max(0, Math.min(index - Math.floor(size / 2), length - size));
  return { start, end: Math.min(length, start + size) };
}

// Only web addresses become links, so nothing like "javascript:" can
const FOUND = /(https?:\/\/[^\s<>"]+)|(?<![\w:.])((?:\d{1,2}:)?[0-5]?\d:[0-5]\d)(?![\w:])/g;

/** A video's description as plain text, links and times, in order. */
export function aboutParts(description) {
  const parts = [];
  let from = 0;
  for (const match of (description ?? "").matchAll(FOUND)) {
    // Punctuation after an address belongs to the sentence
    const link = match[1]?.replace(/[.,;:!?)\]}'’”]+$/, "");
    if (match.index > from) parts.push({ text: description.slice(from, match.index) });
    if (link) parts.push({ link });
    else parts.push({ time: match[2], seconds: match[2].split(":").reduce((sum, part) => sum * 60 + Number(part), 0) });
    from = match.index + (link ?? match[2]).length;
  }
  if (from < (description ?? "").length) parts.push({ text: description.slice(from) });
  return parts;
}
