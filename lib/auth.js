import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { User } from "@/models/User";
import connectDB from "@/lib/db";

function authError(message) {
  return Object.assign(new Error(message), { status: 401, isAuthError: true });
}

// The login is kept in a cookie that scripts can't read
export const SESSION_COOKIE = "persona_session";

function sessionToken(req) {
  return req.headers.get("cookie")?.match(new RegExp(`(?:^|;)\\s*${SESSION_COOKIE}=([^;]*)`))?.[1];
}

export const hasSession = (req) => Boolean(sessionToken(req));

function setSessionCookie(req, response, value, maxAge) {
  const protocol = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() || new URL(req.url).protocol.slice(0, -1);
  response.cookies.set(SESSION_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: protocol === "https",
    path: "/",
    maxAge,
  });
  return response;
}

/**
 * Answers with `body` and logs `user` in for `days` days. The browser is told when the login ends,
 * but never sees the token itself.
 */
export function startSession(req, user, days, body, init) {
  const maxAge = days * 24 * 60 * 60;
  const response = NextResponse.json({ ...body, expiresAt: Date.now() + maxAge * 1000 }, init);
  return setSessionCookie(req, response, user.generateAuthToken(`${days}d`), maxAge);
}

/** Removes the login from this browser. */
export function endSession(req, response) {
  return setSessionCookie(req, response, "", 0);
}

// Checks the signature only. The user can still be deleted or logged out, see authenticate().
function readToken(req) {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is not set");

  const token = sessionToken(req);
  if (!token) throw authError("No token provided");

  let userId;
  let version;
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    userId = decoded.userId || decoded.id; // 'id' was used by older tokens
    version = decoded.v || 0;
  } catch {
    throw authError("Authentication failed");
  }
  if (!userId) throw authError("Authentication failed");
  return { userId, version };
}

/** Returns the user the login cookie belongs to. Throws an error with status 401 otherwise. */
export async function authenticate(req) {
  const { userId, version } = readToken(req);
  await connectDB();
  const user = await User.findById(userId).select("-password");
  if (!user || !user.isActive || version !== (user.tokenVersion || 0)) throw authError("Authentication failed");
  return user;
}

/**
 * Checks the login and runs `read(userId)` at the same time, which saves a trip to the database.
 * Only for reading: when the login turns out to be invalid, the result is thrown away.
 * Returns [user, result].
 */
export async function authenticateAndRead(req, read) {
  const { userId } = readToken(req);
  await connectDB();
  const checking = authenticate(req);
  checking.catch(() => {}); // both are awaited below
  const reading = read(new mongoose.Types.ObjectId(String(userId)));
  reading.catch(() => {});
  return [await checking, await reading];
}
