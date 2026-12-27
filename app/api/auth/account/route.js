import { NextResponse } from "next/server";
import { ApiError, readJson, requireUser, route } from "@/lib/api";
import { endSession } from "@/lib/auth";
import { sendAccountAlert } from "@/lib/mailer";
import ActiveQuizSession from "@/models/ActiveQuizSession";
import ChatSession from "@/models/chatSession.model";
import Claim from "@/models/Claim";
import { ConfidenceCoachSession } from "@/models/ConfidenceCoachSession";
import Feedback from "@/models/Feedback";
import LessonProgress from "@/models/LessonProgress";
import Notification from "@/models/notification.model";
import ProfilePhoto from "@/models/ProfilePhoto";
import QuizQuestion from "@/models/QuizQuestion";
import RateLimit from "@/models/RateLimit";
import Reminder from "@/models/reminder.model";
import User from "@/models/User";
import UserAttempt from "@/models/UserAttempt";
import VideoNote from "@/models/VideoNote";

// Every collection with a userId. Add new ones here, so deleting an account stays complete.
const OWNED = [
  ActiveQuizSession, ChatSession, ConfidenceCoachSession, Feedback, LessonProgress, Notification,
  ProfilePhoto, QuizQuestion, Reminder, UserAttempt, VideoNote,
];

// Deletes the account and everything that belongs to it, for good
export const DELETE = route(async (req) => {
  const { _id } = await requireUser(req, { name: "delete-account", limit: 10 });
  const body = await readJson(req);
  const user = await User.findById(_id);

  if (typeof body.email !== "string" || body.email.trim().toLowerCase() !== user.email) {
    throw new ApiError(400, "The email doesn't match this account.");
  }
  if (user.hasPassword() && !(typeof body.password === "string" && (await user.comparePassword(body.password)))) {
    throw new ApiError(400, "The password is wrong.");
  }

  // The account goes last: if something fails here, the user can still log in and try again
  const ownKey = { _id: { $regex: `:${_id}:` } };
  await Promise.all([
    ...OWNED.map((model) => model.deleteMany({ userId: _id })),
    Claim.deleteMany(ownKey),
    RateLimit.deleteMany(ownKey),
  ]);
  await User.deleteOne({ _id });

  await sendAccountAlert(user, "Your account was deleted", [
    "Your PersonaAI account and its data were deleted, as requested in Settings.",
  ]);
  return endSession(req, NextResponse.json({ success: true }));
});
