import { NextResponse } from 'next/server';
import { OAuth2Client } from 'google-auth-library';
import User from '@/models/User';
import connectDB from '@/lib/db';
import { route } from '@/lib/api';
import { startSession } from '@/lib/auth';
import { safeError } from '@/lib/safe-error';
import { deletePhoto } from '@/lib/profile-photos';

// Returns the profile Google vouches for, or null if the token is not valid for this app.
// The profile is never taken from the request body.
async function verifyGoogleProfile({ credential, accessToken }) {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error('NEXT_PUBLIC_GOOGLE_CLIENT_ID is not set');

  const client = new OAuth2Client(clientId);
  let profile;

  try {
    if (typeof credential === 'string' && credential) {
      // ID token (signup page)
      const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
      profile = ticket.getPayload();
    } else if (typeof accessToken === 'string' && accessToken) {
      // Access token (login page): it must have been issued to this app
      const info = await client.getTokenInfo(accessToken);
      if (info.aud !== clientId) return null;

      const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return null;
      profile = await res.json();
    }
  } catch (err) {
    // Some of these errors end with the token's content, which names the person
    console.warn('Google token verification failed:', String(err.message).split('{')[0]);
    return null;
  }

  if (!profile?.sub || !profile.email || String(profile.email_verified) !== 'true') return null;

  return {
    googleId: profile.sub,
    email: profile.email.toLowerCase(),
    name: profile.name,
    picture: profile.picture,
  };
}

export const POST = route(async (req) => {
  try {
    const profile = await verifyGoogleProfile(await req.json());

    if (!profile) {
      return NextResponse.json({ message: 'Google sign-in failed' }, { status: 401 });
    }

    await connectDB();

    const [firstName = 'User', ...rest] = (profile.name || '').split(/\s+/).filter(Boolean);
    const lastName = rest.join(' ');

    // Prefer the Google account ID, then fall back to the verified email
    let user =
      (await User.findOne({ googleId: profile.googleId })) ||
      (await User.findOne({ email: profile.email }));

    if (user) {
      // Update existing user with Google info if missing
      if (!user.googleId) {
        if (!user.isVerified) {
          // Nobody proved they own this email until now, so whoever set the password may be
          // a stranger. Only the Google owner keeps access.
          user.password = undefined;
          user.resetOTP = undefined;
          user.resetOTPExpiry = undefined;
          user.firstName = firstName;
          user.lastName = lastName;
          user.logOutEverywhere();
        }
        user.googleId = profile.googleId;
        user.picture = profile.picture;
        user.profile.avatar = undefined;
        user.fromGoogle = true;
        user.isVerified = true;
        await user.save();
        await deletePhoto(user._id); // the Google picture takes the place of an uploaded one
      }
    } else {
      // Create new Google user
      const username = profile.email.split('@')[0].toLowerCase();
      let finalUsername = username;
      let counter = 1;
      
      while (await User.findOne({ username: finalUsername })) {
        finalUsername = `${username}${counter}`;
        counter++;
      }

      user = new User({
        username: finalUsername,
        email: profile.email,
        firstName,
        lastName,
        picture: profile.picture,
        googleId: profile.googleId,
        fromGoogle: true,
        isVerified: true,
        isActive: true
      });

      await user.save();
    }

    return startSession(req, user, 7, {
      success: true,
      user: {
        id: user._id,
        email: user.email,
        name: user.fullName,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        picture: user.picture
      }
    });

  } catch (err) {
    console.error("❌ Google auth error:", safeError(err));
    return NextResponse.json({
      message: 'Google sign-in failed'
    }, { status: 500 });
  }
});
