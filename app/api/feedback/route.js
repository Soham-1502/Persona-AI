import { NextResponse } from "next/server";
import { ApiError, clientIp, rateLimit, readJson, requireUser, route, text } from "@/lib/api";
import { hasSession } from "@/lib/auth";
import connectDB from "@/lib/db";
import { mailConfigured, sendMail, simpleEmail } from "@/lib/mailer";
import Feedback from "@/models/Feedback";
import { safeError } from "@/lib/safe-error";

const TYPES = ["feedback", "bug", "feature", "question", "contact", "waitlist"];

// Used by the Help & Feedback window (logged in) and the /contact page (anyone)
export const POST = route(async (req) => {
  let user;
  let loginError;
  if (hasSession(req)) {
    try {
      user = await requireUser(req, { name: "feedback", limit: 10 });
    } catch (error) {
      if (!error.isAuthError) throw error;
      loginError = error; // an ended login counts as a guest
    }
  }

  const body = await readJson(req);
  let sender;
  if (user) {
    sender = { userId: user._id, name: user.fullName, email: user.email };
  } else {
    // The window for logged-in users sends no name, so it is told to log in again
    if (loginError && !body.name && !body.email) throw loginError;
    await rateLimit(`contact:${clientIp(req)}`, 5, 3600);
    sender = { name: text(body.name, "Name", { max: 100 }), email: text(body.email, "Email", { max: 200 }) };
    if (!/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(sender.email)) throw new ApiError(400, "Invalid email");
  }
  const type = TYPES.includes(body.type) ? body.type : "feedback";
  const subject = text(body.subject, "Subject", { max: 150 }).replace(/\s+/g, " ");
  const message = text(body.message, "Message", { max: 5000 });

  await connectDB();
  await Feedback.create({ ...sender, type, subject, message });

  // The message is already saved, so a mail problem is not an error for the sender
  if (mailConfigured()) {
    try {
      await sendMail({
        to: process.env.EMAIL_USER,
        replyTo: sender.email,
        subject: `[${type}] ${subject}`,
        html: simpleEmail(subject, [`From: ${sender.name} (${sender.email})`, ...message.split("\n")], "Sent from the PersonaAI website."),
      });
    } catch (error) {
      console.error("Feedback was saved but could not be emailed:", safeError(error));
    }
  }

  return NextResponse.json({ success: true, message: "Your message has been sent." });
});
