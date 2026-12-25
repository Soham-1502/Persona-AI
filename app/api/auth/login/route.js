import { NextResponse } from "next/server";
import User from "@/models/User";
import Joi from "joi";
import { clientIp, takeSlot } from "@/lib/api";
import connectDB from "@/lib/db";

const MINUTES = 60;

export async function POST(req) {
  try {
    await connectDB();
    
    const body = await req.json();
    
    const { error } = validate(body);
    if (error) {
      console.log("❌ Validation error:", error.details[0].message);
      return NextResponse.json({ message: error.details[0].message }, { status: 400 });
    }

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
      return NextResponse.json(
        { message: "Too many login attempts. Please wait 15 minutes or reset your password." },
        { status: 429 },
      );
    }

    const user = await User.findOne({ email: body.email });
    
    if (!user) {
      return NextResponse.json({ message: "Invalid Email or Password" }, { status: 401 });
    }

    if (user.fromGoogle && !user.hasPassword()) {
      return NextResponse.json(
        {
          code: "GOOGLE_ACCOUNT",
          message: "This account uses Google Sign-In. Click 'Continue with Google' above to log in.",
        },
        { status: 400 },
      );
    }

    const validPassword = await user.comparePassword(body.password);
    
    if (!validPassword) {
      return NextResponse.json({ message: "Invalid Email or Password" }, { status: 401 });
    }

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
  } catch (error) {
    console.error("❌ Login error:", error); // This will show the real error
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}

const validate = (data) => {
  const schema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required(),
    rememberMe: Joi.boolean(),
  });
  return schema.validate(data);
};