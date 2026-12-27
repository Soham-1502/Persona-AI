import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { ApiError, readJson, route } from "@/lib/api";
import connectDB from "@/lib/db";
import { holdReply, takeCodeSlot } from "@/lib/email-codes";
import { emailSignupCode, requireEmailSetUp } from "@/lib/signup";
import { authValidation } from "@/lib/zod/auth.schema";
import PendingSignup from "@/models/PendingSignup";
import User from "@/models/User";

function firstNameFrom(email) {
  const word = email.split("@")[0].split(/[^\p{L}]+/u).find(Boolean) || "Friend";
  return (word[0].toUpperCase() + word.slice(1)).slice(0, 50);
}

// Starts a sign-up. The account is made by verify-signup, once the emailed code is entered.
export const POST = route(async (req) => {
  const { data, error } = authValidation.register.safeParse(await readJson(req));
  if (error) throw new ApiError(400, error.issues[0].message);
  requireEmailSetUp();

  // Usernames are public, so saying that one is taken gives nothing away. Without one,
  // one is made from the email address when the account is created.
  await connectDB();
  const username = (data.username || "").toLowerCase();
  if (username && (await User.exists({ username: { $regex: new RegExp(`^${username}$`, "i") } }))) {
    throw new ApiError(409, "This username is already taken. Please choose another one.");
  }

  const email = data.email.toLowerCase();
  await takeCodeSlot(req, email);

  const started = Date.now();
  const pending = new PendingSignup({
    _id: randomBytes(24).toString("base64url"),
    username,
    email,
    firstName: data.firstName || firstNameFrom(email),
    lastName: data.lastName || "",
    password: await bcrypt.hash(data.password, 12),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  await emailSignupCode(pending);
  await holdReply(started);

  return NextResponse.json(
    { success: true, signupId: pending._id, message: "We sent a code to your email." },
    { status: 201 },
  );
});
