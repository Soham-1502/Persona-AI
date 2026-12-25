import { authFetch } from "@/lib/auth-client";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/** Why push can't be used here, or null when it can. */
export function pushSupport() {
  if (typeof window === "undefined") return null;
  if (!PUBLIC_KEY) return "Push notifications are not set up on this server yet.";
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    return "This browser can't receive push notifications. On an iPhone, add PersonaAI to your Home Screen first.";
  }
  return null;
}

function keyBytes(base64url) {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

async function call(method, body) {
  const res = await authFetch("/api/push", {
    method,
    headers: { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await res.json()).message);
}

export async function enablePush() {
  if ((await Notification.requestPermission()) !== "granted") {
    throw new Error("Notifications are blocked. Allow them for this site in your browser settings.");
  }
  await navigator.serviceWorker.register("/sw.js");
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ||
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(PUBLIC_KEY),
    }));
  await call("POST", { subscription: subscription.toJSON() });
  localStorage.setItem("pushEnabled", "1");
}

/** Push is switched on per browser, so another device can differ. */
export function pushEnabledHere() {
  return localStorage.getItem("pushEnabled") === "1";
}

async function currentSubscription() {
  const registration = await navigator.serviceWorker?.getRegistration();
  return registration?.pushManager.getSubscription();
}

export async function disablePush() {
  const subscription = await currentSubscription();
  await call("DELETE", { endpoint: subscription?.endpoint });
  await forgetThisBrowser();
}

/** On logout: this browser must not keep getting the old user's reminders. */
export async function forgetThisBrowser() {
  localStorage.removeItem("pushEnabled");
  // The server removes the entry when the push service reports it gone
  await (await currentSubscription())?.unsubscribe();
}
