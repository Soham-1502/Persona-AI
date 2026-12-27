import { NextResponse } from "next/server";
import { readJson, route, text } from "@/lib/api";
import connectDB from "@/lib/db";
import { holdReply, takeCodeSlot } from "@/lib/email-codes";
import { emailSignupCode, requireEmailSetUp } from "@/lib/signup";
import PendingSignup from "@/models/PendingSignup";

export const POST = route(async (req) => {
  const signupId = text((await readJson(req)).signupId, "Sign-up ID", { max: 64 });
  requireEmailSetUp();

  await connectDB();
  const pending = await PendingSignup.findOne({ _id: signupId, expiresAt: { $gt: new Date() } });
  if (!pending) {
    const message = "This sign-up has expired. Please start again.";
    return NextResponse.json({ code: "SIGNUP_EXPIRED", message }, { status: 400 });
  }
  await takeCodeSlot(req, pending.email);

  const started = Date.now();
  await emailSignupCode(pending);
  await holdReply(started);
  return NextResponse.json({ success: true, message: "We sent you a new code." });
});
