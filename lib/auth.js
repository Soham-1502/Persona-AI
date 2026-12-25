import jwt from "jsonwebtoken";
import { User } from "@/models/User";
import connectDB from "@/lib/db";

function authError(message) {
  return Object.assign(new Error(message), { status: 401, isAuthError: true });
}

/** Returns the user the Bearer token belongs to. Throws an error with status 401 otherwise. */
export async function authenticate(req) {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is not set");

  const token = req.headers.get("authorization")?.replace("Bearer ", "").trim();
  if (!token) throw authError("No token provided");

  let userId;
  let version;
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    userId = decoded.userId || decoded.id; // 'id' was used by older tokens
    version = decoded.v || 0;
  } catch {
    throw authError("Authentication failed");
  }
  if (!userId) throw authError("Authentication failed");

  await connectDB();
  const user = await User.findById(userId).select("-password");
  if (!user || !user.isActive || version !== (user.tokenVersion || 0)) throw authError("Authentication failed");
  return user;
}
