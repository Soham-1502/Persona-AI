import { NextResponse } from "next/server";
import User from "@/models/User";
import { ApiError, readJson, requireUser, route, text } from "@/lib/api";
import { sendAccountAlert } from "@/lib/mailer";

const profileOf = (user) => ({
    firstName: user.firstName,
    lastName: user.lastName,
    name: user.fullName,
    username: user.username,
    email: user.email,
    picture: user.picture || "",
    bio: user.profile?.bio || "",
});

// GET /api/auth/profile — fetch current user's profile
export const GET = route(async (req) => {
    return NextResponse.json({ success: true, user: profileOf(await requireUser(req)) });
});

// PUT /api/auth/profile — update current user's profile
export const PUT = route(async (req) => {
    const user = await requireUser(req, { name: "profile", limit: 30 });
    const body = await readJson(req);

    const before = { firstName: user.firstName, lastName: user.lastName, username: user.username };
    user.firstName = text(body.firstName, "First name", { max: 50, required: false }) || user.firstName;
    if (body.lastName !== undefined) user.lastName = text(body.lastName, "Last name", { max: 50, required: false });
    if (body.bio !== undefined) user.profile.bio = text(body.bio, "Bio", { max: 1000, required: false });

    const username = text(body.username, "Username", { max: 64, required: false });
    if (username && username !== user.username) {
        if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
            throw new ApiError(400, "Username must be 3-20 letters, numbers, or underscores");
        }
        user.username = username.toLowerCase();
        if (await User.exists({ username: user.username, _id: { $ne: user._id } })) {
            throw new ApiError(409, "Username already taken");
        }
    }

    if (body.picture !== undefined) {
        const picture = text(body.picture, "Picture", { max: 7 * 1024 * 1024, required: false });
        if (picture && !/^(https:\/\/|data:image\/(png|jpe?g|gif|webp);base64,)/.test(picture)) {
            throw new ApiError(400, "Invalid picture");
        }
        user.picture = picture;
    }
    Object.assign(user.profile, { firstName: user.firstName, lastName: user.lastName, avatar: user.picture });

    try {
        await user.save();
    } catch (error) {
        if (error.code === 11000) throw new ApiError(409, "Username already taken");
        throw error;
    }

    const changed = Object.keys(before).filter((key) => before[key] !== user[key]);
    if (changed.length) {
        await sendAccountAlert(user, "Your profile was changed", [
            `Your name is now ${user.fullName} and your username is ${user.username}.`,
            "If this wasn't you, reset your password.",
        ]);
    }

    return NextResponse.json({ success: true, message: "Profile updated successfully", user: profileOf(user) });
});
