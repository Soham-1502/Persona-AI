import { NextResponse } from "next/server";
import { ApiError, readJson, route, text } from "@/lib/api";
import { googleAccountEmail, resetCodeEmail } from "@/lib/auth-emails";
import connectDB from "@/lib/db";
import { CODE_MINUTES, createCode, hashCode, holdReply, takeCodeSlot } from "@/lib/email-codes";
import { mailConfigured, sendMail } from "@/lib/mailer";
import { User } from "@/models/User";
import { safeError } from "@/lib/safe-error";

// Same reply for every address. What happened goes to that inbox.
const SENT_MESSAGE = "If an account exists, a code has been sent.";
const UNAVAILABLE = "Password reset is not available right now. Please try again later.";

export const POST = route(async (req) => {
  // Under `npm run dev` the reply says why no email went out. Production stays neutral.
  const isDev = process.env.NODE_ENV === "development";
  const email = text((await readJson(req)).email, "Email", { max: 254 }).toLowerCase();

  // Before looking for the account, so this answer is the same for every address
  if (!mailConfigured()) {
    console.error("Forgot password: EMAIL_USER or EMAIL_PASS is not set.");
    throw new ApiError(
      503,
      isDev ? "EMAIL_USER or EMAIL_PASS is not set. Add them to .env.local and restart the server." : UNAVAILABLE,
    );
  }
  await takeCodeSlot(req, email);

  const started = Date.now();
  await connectDB();
  const user = await User.findOne({ email });

  if (!user && isDev) {
    const message = `No account found for ${email} in this database. No email was sent.`;
    console.warn(`Forgot password: ${message}`);
    throw new ApiError(404, message);
  }

  if (user) {
    let mail;
    if (user.hasPassword()) {
      const code = createCode();
      await User.updateOne(
        { _id: user._id },
        { $set: { resetOTP: hashCode(code), resetOTPExpiry: Date.now() + CODE_MINUTES * 60 * 1000, resetOTPAttempts: 0 } },
      );
      mail = resetCodeEmail(code);
    } else {
      mail = googleAccountEmail();
    }

    try {
      await sendMail({ to: user.email, ...mail });
    } catch (error) {
      console.error("Forgot password: email could not be sent:", safeError(error));
      if (isDev) return NextResponse.json({ message: `Email could not be sent: ${error.message}` }, { status: 500 });
    }
  }

  await holdReply(started);
  return NextResponse.json({ message: SENT_MESSAGE });
});
