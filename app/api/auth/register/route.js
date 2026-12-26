import { NextResponse } from "next/server";
import User from "@/models/User";
import Joi from "joi";
import { clientIp, takeSlot } from "@/lib/api";
import connectDB from "@/lib/db";

export async function POST(req) {
  try {
    await connectDB();

    const body = await req.json();

    // Validate input
    const { error } = validate(body);
    if (error) {
      console.log("❌ Validation error:", error.details[0].message);
      return NextResponse.json(
        { message: error.details[0].message },
        { status: 400 },
      );
    }

    if (!(await takeSlot(`register:${clientIp(req)}`, 30, 3600))) {
      return NextResponse.json(
        { message: "Too many new accounts from this network. Please try again in an hour." },
        { status: 429 },
      );
    }

    // Check if user already exists (including Google users)
    const existingUser = await User.findOne({ email: body.email });
    if (existingUser) {
      if (existingUser.fromGoogle) {
        return NextResponse.json(
          {
            message:
              "This email is registered with Google. Please use Google Sign In.",
          },
          { status: 409 },
        );
      }
      return NextResponse.json(
        {
          message: "User with this email already exists",
        },
        { status: 409 },
      );
    }

    // Without a username, one is made from the email address
    const emailName = body.email.split("@")[0];
    let username = (body.username || "").toLowerCase();
    if (username) {
      // Check if username already exists (case-insensitive)
      const existingUsername = await User.findOne({
        username: { $regex: new RegExp(`^${username}$`, 'i') }
      });
      if (existingUsername) {
        return NextResponse.json(
          {
            message: "This username is already taken. Please choose another one.",
          },
          { status: 409 },
        );
      }
    } else {
      username = await freeUsername(emailName);
    }

    // Create new user
    const newUser = new User({
      username,
      email: body.email,
      password: body.password, // Will be hashed automatically by pre-save middleware
      firstName: body.firstName || firstNameFrom(emailName),
      lastName: body.lastName || "",
      fromGoogle: false,
      isVerified: false,
      isActive: true,
    });

    await newUser.save();

    // Generate token
    const token = newUser.generateAuthToken();

    return NextResponse.json(
      {
        data: token,
        token: token, // Include both for compatibility
        message: "Account created successfully",
        user: {
          email: newUser.email,
          name: `${newUser.firstName} ${newUser.lastName}`,
          username: newUser.username,
          firstName: newUser.firstName,
          lastName: newUser.lastName,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("❌ Registration error:", error);
    return NextResponse.json(
      { message: "Internal Server Error" },
      { status: 500 },
    );
  }
}

async function freeUsername(emailName) {
  const base = emailName.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 14).padEnd(3, "0");
  let username = base;
  while (await User.exists({ username })) username = `${base}${Math.floor(Math.random() * 100000)}`;
  return username;
}

function firstNameFrom(emailName) {
  const word = emailName.split(/[^\p{L}]+/u).find(Boolean) || "Friend";
  return (word[0].toUpperCase() + word.slice(1)).slice(0, 50);
}

const validate = (data) => {
  const schema = Joi.object({
    username: Joi.string()
      .min(3)
      .max(20)
      .pattern(/^[a-zA-Z0-9_]+$/)
      .allow("")
      .label("Username")
      .messages({
        'string.pattern.base': 'Username can only contain letters, numbers, and underscores',
      }),
    firstName: Joi.string().max(50).allow("").label("First name"),
    lastName: Joi.string().max(50).allow("").label("Last name"),
    email: Joi.string().email().required().label("Email"),
    password: Joi.string().min(6).max(100).required().label("Password"),
  });
  return schema.validate(data);
};