import { NextResponse } from "next/server";
import { User } from "@/models/User";
import connectDB from "@/lib/db";
import { sendAccountAlert } from "@/lib/mailer";
import { newPassword as passwordRule } from "@/lib/zod/auth.schema";

const MAX_ATTEMPTS = 5;

export async function POST(req) {
  try {
    await connectDB();

    const { email, otp, newPassword } = await req.json();

    if (![email, otp, newPassword].every((v) => typeof v === "string" && v)) {
      return NextResponse.json({ message: "All fields required" }, { status: 400 });
    }

    // Checked first, so a password that is refused doesn't use up an attempt
    const checked = passwordRule.safeParse(newPassword);
    if (!checked.success) {
      return NextResponse.json({ message: checked.error.issues[0].message }, { status: 400 });
    }

    // Count the attempt before comparing, so parallel guesses cannot exceed the limit
    const user = await User.findOneAndUpdate(
      {
        email,
        resetOTP: { $ne: null },
        resetOTPExpiry: { $gt: Date.now() },
        resetOTPAttempts: { $not: { $gte: MAX_ATTEMPTS } },
      },
      { $inc: { resetOTPAttempts: 1 } },
      { returnDocument: "after" },
    );

    if (!user || user.resetOTP !== otp) {
      return NextResponse.json({ message: "Invalid or expired OTP" }, { status: 400 });
    }

    // Check if new password is the same as current password
    const isSamePassword = await user.comparePassword(newPassword);

    if (isSamePassword) {
      return NextResponse.json(
        { message: "New password cannot be the same as your current password" },
        { status: 400 }
      );
    }

    // We set the password directly and let the User model's pre-save middleware handle the hashing
    // This prevents double-hashing if we hashed it here and then called save()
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
  } catch (error) {
    console.error("Verify OTP Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}