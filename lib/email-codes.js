/** The 6-digit codes sent by email, for password reset and sign-up, and the limits on them. */
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { ApiError, clientIp, takeSlot } from "@/lib/api";

export const CODE_MINUTES = 10;

export const createCode = () => String(randomInt(100000, 1000000));

/** Only this is stored, so a code can't be read from the database. */
export function hashCode(code) {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is not set");
  return createHmac("sha256", process.env.JWT_SECRET).update(`email-code:${code}`).digest("hex");
}

export function codeMatches(code, hash) {
  const given = Buffer.from(hashCode(code));
  const stored = Buffer.from(String(hash || ""));
  return given.length === stored.length && timingSafeEqual(given, stored);
}

/** One more email to `email`: 5 an hour for an address and 20 an hour for a network. */
export async function takeCodeSlot(req, email) {
  // The network first, so that a blocked network can't use up other people's allowance
  const allowed =
    (await takeSlot(`code-ip:${clientIp(req)}`, 20, 3600)) && (await takeSlot(`code-email:${email}`, 5, 3600));
  if (!allowed) throw new ApiError(429, "Too many codes requested. Please try again in an hour.");
}

/** One more try at entering a code. Each code also has its own limit of 5. */
export async function takeGuessSlot(req) {
  if (!(await takeSlot(`code-guess:${clientIp(req)}`, 30, 15 * 60))) {
    throw new ApiError(429, "Too many attempts. Please wait 15 minutes.");
  }
}

export const timing = { minReplyMs: 3000 };

/**
 * Waits until `minReplyMs` have passed since `started`, so that the time a reply takes
 * doesn't show whether an email was sent, or which one.
 */
export async function holdReply(started) {
  const wait = started + timing.minReplyMs - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}
