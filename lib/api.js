import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { authenticate } from "@/lib/auth";
import connectDB from "@/lib/db";
import RateLimit from "@/models/RateLimit";
import { reportError } from "@/lib/report-error";

/** An error whose message is safe to show to the user. */
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Browsers name the website a change comes from. Another website must not act with the login cookie.
function fromAnotherSite(req) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return false;
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "cross-site";
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || new URL(req.url).host;
  try {
    return new URL(origin).host !== host;
  } catch {
    return true; // "null", sent by sandboxed pages
  }
}

// "GET /api/dashboard/reminders/[id]": the real ID is never stored
async function patternOf(req, ctx) {
  let path = new URL(req.url).pathname;
  for (const [name, value] of Object.entries((await ctx?.params) ?? {})) path = path.replace(`/${value}`, `/[${name}]`);
  return `${req.method} ${path}`;
}

/**
 * Wraps a route handler. Changes sent from other websites are refused. ApiErrors and auth errors keep their status and message;
 * anything else is logged, stored for the owner and answered with a generic 500.
 */
export function route(handler) {
  return async (req, ctx) => {
    try {
      if (fromAnotherSite(req)) throw new ApiError(403, "This request came from another website.");
      return await handler(req, ctx);
    } catch (error) {
      const status = error.isAuthError || error instanceof ApiError ? error.status : 500;
      if (status === 500) await reportError(await patternOf(req, ctx), error);
      const message = status === 500 ? "Something went wrong. Please try again." : error.message;
      return NextResponse.json({ success: false, message, error: message }, { status });
    }
  };
}

/** Counts one use of `key`. Returns false once `limit` uses are reached in the window. */
export async function takeSlot(key, limit, windowSec) {
  await connectDB();
  const slot = Math.floor(Date.now() / (windowSec * 1000));
  const update = () =>
    RateLimit.findOneAndUpdate(
      { _id: `${key}:${slot}` },
      {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt: new Date((slot + 1) * windowSec * 1000) },
      },
      { upsert: true, returnDocument: "after" },
    );
  let doc;
  try {
    doc = await update();
  } catch (error) {
    if (error.code !== 11000) throw error; // two first uses at the same moment
    doc = await update();
  }
  return doc.count <= limit;
}

/** Gives back a use taken with takeSlot, for something that didn't happen after all. */
export async function releaseSlot(key, windowSec) {
  const slot = Math.floor(Date.now() / (windowSec * 1000));
  await RateLimit.updateOne({ _id: `${key}:${slot}` }, { $inc: { count: -1 } });
}

export async function rateLimit(key, limit, windowSec) {
  if (!(await takeSlot(key, limit, windowSec))) {
    throw new ApiError(429, "Too many requests. Please try again later.");
  }
}

/** Returns the logged-in user, or throws 401. With `limit`, also applies a per-user limit (per hour by default). */
export async function requireUser(req, { name, limit, windowSec = 3600 } = {}) {
  const user = await authenticate(req);
  if (limit) await rateLimit(`${name}:${user._id}`, limit, windowSec);
  return user;
}

export function clientIp(req) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

export async function readJson(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    throw new ApiError(400, "Invalid request body");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(400, "Invalid request body");
  return body;
}

/** Validates a text field. Only strings pass, so query operators like { $ne: null } are refused. */
export function text(value, field, { max = 500, required = true } = {}) {
  if (value === undefined || value === null || value === "") {
    if (required) throw new ApiError(400, `${field} is required`);
    return "";
  }
  if (typeof value !== "string") throw new ApiError(400, `${field} must be text`);
  const trimmed = value.trim();
  if (required && !trimmed) throw new ApiError(400, `${field} is required`);
  if (trimmed.length > max) throw new ApiError(400, `${field} is too long`);
  return trimmed;
}

/** Speech and other text that is shortened, not refused, when it is too long. */
export function longText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function idField(value) {
  if (typeof value !== "string" || !mongoose.isValidObjectId(value)) throw new ApiError(400, "Invalid ID");
  return value;
}

export function number(value, field, { min = 0, max }) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new ApiError(400, `${field} must be a number from ${min} to ${max}`);
  }
  return value;
}

export function audioFile(formData, name, maxBytes = 25 * 1024 * 1024) {
  const file = formData.get(name);
  if (!file || typeof file === "string") throw new ApiError(400, "No audio file found in request.");
  if (file.size > maxBytes) throw new ApiError(413, "The recording is too large.");
  return file;
}
