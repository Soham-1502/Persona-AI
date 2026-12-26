import bcrypt from "bcryptjs";
import Joi from "joi";
import { NextResponse } from "next/server";
import { ApiError, clientIp, readJson, route, takeSlot } from "@/lib/api";
import connectDB from "@/lib/db";
import User from "@/models/User";

const MINUTES = 60;

// The same for a wrong password, an unknown email and a Google account, so it doesn't show who has one
const REFUSED = "Invalid email or password. If you signed up with Google, use Continue with Google.";

// Checked when there is no password to check, so that the reply takes as long
const NO_PASSWORD_HASH = "$2b$12$51QZMPtl5dZ63DbxKaK3MurKEagdIyNI3Ey.1dOSIv7AoIqpbufAW";

const schema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required(),
  rememberMe: Joi.boolean(),
});

export const POST = route(async (req) => {
  const body = await readJson(req);
  const { error } = schema.validate(body);
  if (error) throw new ApiError(400, error.details[0].message);

  // Slows down password guessing. The tightest limit is per email and address together,
  // so a stranger's wrong guesses don't quickly lock out the real owner.
  const email = body.email.trim().toLowerCase();
  const ip = clientIp(req);
  const allowed = await Promise.all([
    takeSlot(`login:${email}:${ip}`, 10, 15 * MINUTES),
    takeSlot(`login-ip:${ip}`, 100, 15 * MINUTES),
    takeSlot(`login-email:${email}`, 100, 60 * MINUTES),
  ]);
  if (allowed.includes(false)) {
    throw new ApiError(429, "Too many login attempts. Please wait 15 minutes or reset your password.");
  }

  await connectDB();
  const user = await User.findOne({ email });
  const valid = user?.hasPassword()
    ? await user.comparePassword(body.password)
    : (await bcrypt.compare(body.password, NO_PASSWORD_HASH), false);
  if (!valid) throw new ApiError(401, REFUSED);

  const token = user.generateAuthToken(body.rememberMe ? "30d" : "1d");

  return NextResponse.json({
    data: token,
    message: "Login successful",
    user: {
      id: user._id,
      email: user.email,
      name: user.fullName,
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      picture: user.picture,
    },
  });
});
