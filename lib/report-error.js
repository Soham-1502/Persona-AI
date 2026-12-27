/**
 * Keeps errors in the database, for the emails to the owner (lib/error-emails.js). No outside
 * service gets them. What is stored never names a person or repeats what someone wrote.
 */
import { createHash } from "node:crypto";
import connectDB from "@/lib/db";
import { safeError } from "@/lib/safe-error";
import ErrorReport from "@/models/ErrorReport";

const GIVE_UP_MS = 2000;
export const MAX_BROWSER_KINDS = 200;

// Quoted text may be something a person wrote. A short single word is kept: it is usually a field name.
const QUOTED = /(?<![\p{L}\p{N}])(["'`“])((?:(?!\1|”)[^\n])*)(\1|”)(?![\p{L}\p{N}])/gu;
const WORD = /^[\w$.[\]-]{0,30}$/;

/** Removes email and network addresses, IDs, the part of an address after "?", and quoted text. */
export function scrub(value) {
  return String(value ?? "")
    .replace(/[\w.+-]+(@|%40)[\w-]+(\.[\w-]+)+/gi, "[email]")
    .replace(/((?:https?:\/\/|\/)[^\s?#"'()]*)[?#][^\s"'():]*/g, "$1")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[address]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b|\b[0-9a-f]{24}\b|[\w-]{32,}/gi, "[id]")
    .replace(QUOTED, (all, open, inside, close) => (WORD.test(inside) ? all : `${open}…${close}`));
}

/** The first line of the message, and where in the code it happened. */
function describe(error) {
  const [first, ...rest] = safeError(error).split("\n");
  const frames = rest.filter((line) => /^\s+at /.test(line)).slice(0, 5);
  return [scrub(first).slice(0, 300), ...frames.map((line) => scrub(line.trim()).slice(0, 200))].join("\n");
}

async function save({ source, place, name, text }) {
  await connectDB();
  // The same kind of error: numbers and IDs in the message don't matter
  const message = text.split("\n")[0].replace(/\[id\]|[0-9a-f]{8,}|\d+/gi, "#");
  const _id = createHash("sha256").update([source, place, name, message].join("\n")).digest("hex");
  const now = new Date();
  const update = () =>
    ErrorReport.updateOne(
      { _id },
      {
        $inc: { count: 1 },
        $set: { lastSeen: now, pending: true },
        $setOnInsert: { place, source, text, firstSeen: now, emailedAt: null },
      },
      { upsert: true },
    );
  let result;
  try {
    result = await update();
  } catch (error) {
    if (error.code !== 11000) throw error; // two first times at the same moment
    result = await update();
  }
  // Anyone can send browser errors, so only so many kinds are kept
  if (source === "browser" && result.upsertedCount) {
    if ((await ErrorReport.countDocuments({ source })) > MAX_BROWSER_KINDS) await ErrorReport.deleteOne({ _id });
  }
}

/** Stores one error. Never throws, and gives up after 2 seconds, so it can't hold up a request. */
export async function storeError(entry) {
  let timer;
  try {
    await Promise.race([
      save(entry),
      new Promise((_, reject) => (timer = setTimeout(() => reject(new Error("It took too long")), GIVE_UP_MS))),
    ]);
  } catch (error) {
    console.error("The error report could not be saved:", safeError(error));
  } finally {
    clearTimeout(timer);
  }
}

/** Logs a server error and stores it. `where` is a route pattern or the name of a step, without IDs. */
export async function reportError(where, error) {
  console.error(`[${where}]`, safeError(error));
  if (error instanceof Object) error.reported = true; // counted once, also if Next.js sees it too
  await storeError({ source: "server", place: where, name: String(error?.name ?? "Error"), text: describe(error) });
}
