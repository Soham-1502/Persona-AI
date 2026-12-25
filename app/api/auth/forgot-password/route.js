import { NextResponse } from "next/server";
import { User } from "@/models/User";
import nodemailer from "nodemailer";
import { randomInt } from "node:crypto";
import connectDB from "@/lib/db";

// With 5 guesses per code, this allows at most 25 guesses per account per hour
const MAX_CODES_PER_HOUR = 5;

// Same reply whether or not the account exists
const SENT_MESSAGE = "If an account exists with this email, a reset code has been sent.";
const SEND_FAILED = "We could not send the reset email. Please try again later.";

export async function POST(req) {
  // Under `npm run dev` the reply says why no email went out. Production stays neutral.
  const isDev = process.env.NODE_ENV === "development";

  try {
    await connectDB();
    const { email } = await req.json();

    if (typeof email !== "string" || !email) {
      return NextResponse.json({ message: "Email is required" }, { status: 400 });
    }

    const user = await User.findOne({ email });
    if (!user) {
      if (isDev) {
        const message = `No account found for ${email} in this database. No email was sent.`;
        console.warn(`Forgot password: ${message}`);
        return NextResponse.json({ message }, { status: 404 });
      }
      return NextResponse.json({ message: SENT_MESSAGE });
    }

    if (user.fromGoogle && !user.hasPassword()) {
      return NextResponse.json(
        { code: "GOOGLE_ACCOUNT", message: "You signed up with Google, so you don't need a password." },
        { status: 400 },
      );
    }

    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
      const message = "EMAIL_USER or EMAIL_PASS is not set.";
      console.error(`Forgot password: ${message}`);
      return NextResponse.json(
        { message: isDev ? `${message} Add them to .env.local and restart the server.` : SEND_FAILED },
        { status: 500 },
      );
    }

    const otp = String(randomInt(100000, 1000000));
    const now = Date.now();
    const code = { resetOTP: otp, resetOTPExpiry: now + 10 * 60 * 1000, resetOTPAttempts: 0 };

    // Conditional updates, so concurrent requests cannot get past the limit.
    // First try to open a new one-hour window, then to use a slot in the current one.
    let update = await User.updateOne(
      {
        _id: user._id,
        $or: [
          { resetOTPWindowStart: null },
          { resetOTPWindowStart: { $lte: now - 60 * 60 * 1000 } },
        ],
      },
      { $set: { ...code, resetOTPWindowStart: now, resetOTPSendCount: 1 } },
    );
    if (!update.matchedCount) {
      update = await User.updateOne(
        { _id: user._id, resetOTPSendCount: { $lt: MAX_CODES_PER_HOUR } },
        { $set: code, $inc: { resetOTPSendCount: 1 } },
      );
    }
    if (!update.matchedCount) {
      return NextResponse.json(
        { message: "Too many reset codes requested. Please try again in an hour." },
        { status: 429 },
      );
    }

    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 10000,
    });

    const mail = {
      from: `"PersonaAI Support" <${process.env.EMAIL_USER}>`,
      to: user.email,
      subject: `Reset your PersonaAI password: ${otp}`,
      html: `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f3f4f6; padding: 40px 0;">
          <div style="max-width: 500px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);">
            <div style="background: linear-gradient(135deg, #9067c6 0%, #df58cd 100%); padding: 35px; text-align: center;">
               <h1 style="color: #ffffff; margin: 0; font-size: 28px; font-weight: 800; letter-spacing: -0.5px;">PersonaAI</h1>
            </div>
            <div style="padding: 40px 30px; text-align: center;">
              <h2 style="color: #111827; margin-top: 0; font-size: 22px; font-weight: 700;">Account Recovery</h2>
              <p style="color: #4b5563; font-size: 16px; line-height: 1.6; margin-bottom: 30px;">
                Hello,<br>We received a request to reset your password. Use the verification code below to complete the process.
              </p>
              
              <div style="background: linear-gradient(135deg, rgba(144, 103, 198, 0.05) 0%, rgba(223, 88, 205, 0.05) 100%); border: 2px dashed #9067c6; border-radius: 12px; padding: 30px; margin-bottom: 30px;">
                <span style="font-family: 'Courier New', Courier, monospace; font-size: 42px; font-weight: 800; letter-spacing: 12px; color: #9067c6; display: block;">${otp}</span>
              </div>
              
              <p style="color: #6b7280; font-size: 14px; margin-bottom: 0;">
                This code is valid for <strong>10 minutes</strong>. 
                <br>For security, please do not share this code with anyone.
              </p>
            </div>
            <div style="background-color: #f9fafb; padding: 25px; text-align: center; border-top: 1px solid #f3f4f6;">
              <p style="color: #9ca3af; font-size: 12px; margin: 0;">
                If you didn't request this reset, you can safely ignore this email.
              </p>
              <div style="margin-top: 15px; border-top: 1px solid #f3f4f6; padding-top: 15px;">
                <p style="color: #9ca3af; font-size: 11px; margin: 0;">
                  © ${new Date().getFullYear()} PersonaAI Platform. All rights reserved.
                </p>
              </div>
            </div>
          </div>
        </div>
      `,
    };

    try {
      await transporter.sendMail(mail);
    } catch (error) {
      console.error("Forgot password: email could not be sent:", error);
      // Do not let failed local attempts use up the hourly limit
      if (isDev) await User.updateOne({ _id: user._id }, { $inc: { resetOTPSendCount: -1 } });
      return NextResponse.json(
        { message: isDev ? `Email could not be sent: ${error.message}` : SEND_FAILED },
        { status: 500 },
      );
    }

    return NextResponse.json({ message: SENT_MESSAGE });
  } catch (error) {
    console.error("Forgot password error:", error);
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}