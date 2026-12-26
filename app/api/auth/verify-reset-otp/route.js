import { NextResponse } from "next/server";
import { ApiError, readJson, route } from "@/lib/api";
import connectDB from "@/lib/db";
import { codeMatches, takeGuessSlot } from "@/lib/email-codes";
import { sendAccountAlert } from "@/lib/mailer";
import { newPassword as passwordRule } from "@/lib/zod/auth.schema";
import { User } from "@/models/User";

const MAX_ATTEMPTS = 5;

export const POST = route(async (req) => {
  const { email, otp, newPassword } = await readJson(req);
  if (![email, otp, newPassword].every((v) => typeof v === "string" && v)) {
    throw new ApiError(400, "All fields required");
  }

  // Checked first, so a password that is refused doesn't use up an attempt
  const checked = passwordRule.safeParse(newPassword);
  if (!checked.success) throw new ApiError(400, checked.error.issues[0].message);
  await takeGuessSlot(req);

  // Count the attempt before comparing, so parallel guesses cannot exceed the limit
  await connectDB();
  const user = await User.findOneAndUpdate(
    {
      email: email.trim().toLowerCase(),
      resetOTP: { $ne: null },
      resetOTPExpiry: { $gt: Date.now() },
      resetOTPAttempts: { $not: { $gte: MAX_ATTEMPTS } },
    },
    { $inc: { resetOTPAttempts: 1 } },
    { returnDocument: "after" },
  );

  if (!user || !codeMatches(otp.trim(), user.resetOTP)) throw new ApiError(400, "Invalid or expired OTP");

  if (await user.comparePassword(newPassword)) {
    throw new ApiError(400, "New password cannot be the same as your current password");
  }

  // Set directly: the User model hashes it on save
  user.password = newPassword;
  user.resetOTP = undefined;
  user.resetOTPExpiry = undefined;
  user.isVerified = true; // the code proved they own this email
  user.logOutEverywhere();
  await user.save();

  await sendAccountAlert(user, "Your password was changed", [
    "The password of your PersonaAI account was just reset with a code sent to this address.",
    "If this wasn't you, reset your password again and secure your email account.",
  ]);

  return NextResponse.json({ message: "Password reset successful" });
});
