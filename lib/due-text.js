import { DEFAULT_TIME_ZONE, dayOf } from "@/lib/activity";

/** "Due today at 9:00 am", in the user's time zone. An email or push can arrive after the time itself. */
export function dueText(date, timeZone, now = new Date()) {
  let zone = timeZone || DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
  } catch {
    zone = DEFAULT_TIME_ZONE; // a saved zone this server doesn't know
  }
  const time = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" })
    .format(date)
    .replace(/\s+/g, " ")
    .toLowerCase();
  const day = dayOf(date, zone);
  if (day === dayOf(now, zone)) return `Due today at ${time}`;
  if (day === dayOf(now - 24 * 60 * 60 * 1000, zone)) return `Due yesterday at ${time}`;
  const written = new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "long" }).format(date);
  return `Due on ${written} at ${time}`;
}
