// The bell and the pop-up for a new notification. Neither may ever break the page.

/**
 * Which notification is new: the newest unread one that is later than `announced`, the time (in
 * milliseconds) of the newest one already announced in this browser. With nothing announced yet
 * (null), nothing is new. `newest` is the time to remember.
 */
export function whatIsNew(notifications, announced) {
  const time = (notification) => Date.parse(notification.createdAt) || 0;
  const newestFirst = [...notifications].sort((a, b) => time(b) - time(a));
  const latest =
    announced === null ? null : newestFirst.find((n) => !n.read && time(n) > announced) ?? null;
  return { latest, newest: Math.max(announced ?? 0, newestFirst.length ? time(newestFirst[0]) : 0) };
}

/** Plays a short two-tone bell for a new notification. Made in the browser, so no sound file is needed. */
export function playBell() {
  try {
    const context = new AudioContext();
    if (context.state === "suspended") {
      context.close(); // browsers allow no sound before the first click on the page
      return;
    }
    const now = context.currentTime;
    for (const [pitch, start] of [[880, 0], [1320, 0.15]]) {
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.0001, now + start);
      volume.gain.exponentialRampToValueAtTime(0.25, now + start + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + start + 1);
      tone.connect(volume).connect(context.destination);
      tone.start(now + start);
      tone.stop(now + start + 1);
      if (start > 0) tone.onended = () => context.close();
    }
  } catch {
    // No sound here
  }
}

/** Shows a notification as a pop-up, if the user allowed that. */
export async function showPopup({ _id, title, message }) {
  try {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const options = { body: message, icon: "/favicon.ico", tag: _id, data: { url: "/dashboard" } };
    if (!navigator.serviceWorker) {
      new Notification(title, options);
      return;
    }
    // Android only shows pop-ups through a service worker
    await navigator.serviceWorker.register("/sw.js");
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(title, options);
  } catch (error) {
    console.warn("The pop-up could not be shown:", error.name);
  }
}
