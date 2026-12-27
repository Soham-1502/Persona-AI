import { NextResponse } from "next/server";
import { ApiError, readJson, route, text } from "@/lib/api";
import { startSession } from "@/lib/auth";
import connectDB from "@/lib/db";
import { codeMatches, takeGuessSlot } from "@/lib/email-codes";
import { authValidation } from "@/lib/zod/auth.schema";
import PendingSignup from "@/models/PendingSignup";
import User from "@/models/User";

const MAX_ATTEMPTS = 5;

/** A username made from the email address, for people who didn't choose one. */
async function freeUsername(email) {
  const base = email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 14).padEnd(3, "0");
  let username = base;
  while (await User.exists({ username })) username = `${base}${Math.floor(Math.random() * 100000)}`;
  return username;
}

// Creates the account once the emailed code is right, and logs in
export const POST = route(async (req) => {
  const body = await readJson(req);
  const signupId = text(body.signupId, "Sign-up ID", { max: 64 });
  const code = text(body.code, "Code", { max: 12 });
  // Only sent when the first choice was taken while the person was confirming
  let username = text(body.username, "Username", { max: 20, required: false });
  if (username) {
    const checked = authValidation.register.shape.username.safeParse(username);
    if (!checked.success) throw new ApiError(400, checked.error.issues[0].message);
    username = username.toLowerCase();
  }
  await takeGuessSlot(req);

  // Count the attempt before comparing, so parallel guesses cannot exceed the limit
  await connectDB();
  const now = new Date();
  const pending = await PendingSignup.findOneAndUpdate(
    { _id: signupId, attempts: { $lt: MAX_ATTEMPTS }, codeExpires: { $gt: now }, expiresAt: { $gt: now } },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  );
  if (!pending || !codeMatches(code, pending.codeHash)) {
    throw new ApiError(400, "The code is wrong or has expired.");
  }

  const user = new User({
    username: username || pending.username || (await freeUsername(pending.email)),
    email: pending.email,
    password: pending.password,
    firstName: pending.firstName,
    lastName: pending.lastName,
    isVerified: true,
  });
  user.$locals.passwordIsHashed = true;

  try {
    await user.save();
  } catch (error) {
    if (error.code !== 11000) throw error;
    if (await User.exists({ email: pending.email })) {
      // Made since the code was sent, for example with Google
      await PendingSignup.deleteOne({ _id: signupId });
      throw new ApiError(409, "You already have an account with this email. Please log in.");
    }
    // The code was right, so this doesn't count as an attempt
    await PendingSignup.updateOne({ _id: signupId }, { $inc: { attempts: -1 } });
    const message = "That username was just taken. Please choose another one.";
    return NextResponse.json({ code: "USERNAME_TAKEN", message }, { status: 409 });
  }
  await PendingSignup.deleteOne({ _id: signupId });

  return startSession(
    req,
    user,
    7,
    {
      message: "Account created successfully",
      user: {
        id: user._id,
        email: user.email,
        name: user.fullName,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
      },
    },
    { status: 201 },
  );
});
