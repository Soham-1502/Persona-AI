import { sendNotification } from "web-push";
import { reportError } from "@/lib/report-error";
import User from "@/models/User";

// Push messages go only to the browsers' own push services, never to an arbitrary address
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /\.push\.services\.mozilla\.com$/,
  /\.push\.apple\.com$/,
  /\.notify\.windows\.com$/,
];

export function isPushEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
}

export function pushConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

/** Sends a push message to each of the user's browsers. Never throws. */
export async function sendPush(user, payload) {
  if (!user.settings?.push || !user.pushSubscriptions?.length || !pushConfigured()) return;

  const vapidDetails = {
    subject: `mailto:${process.env.EMAIL_USER || "support@example.com"}`,
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY,
  };
  await Promise.all(
    user.pushSubscriptions.map(async ({ endpoint, keys }) => {
      try {
        await sendNotification(
          { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
          JSON.stringify(payload),
          { vapidDetails, timeout: 10000 },
        );
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          // The browser cancelled this subscription
          await User.updateOne({ _id: user._id }, { $pull: { pushSubscriptions: { endpoint } } });
        } else {
          const answer = error.statusCode ? `The push service answered ${error.statusCode}` : error.message;
          await reportError("push message", new Error(answer));
        }
      }
    }),
  );
}
