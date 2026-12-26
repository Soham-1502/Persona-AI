export function formatDate(dateString, now = new Date()) {
  if (!dateString) return "No scheduled date";

  const date = new Date(dateString);
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const day = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }),
  });

  if (date < now) return `Overdue: ${day} at ${time}`;

  // Calendar days from today, in the browser's time zone
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((midnight(date) - midnight(now)) / (24 * 60 * 60 * 1000));

  if (days === 0) return `Today at ${time}`;
  if (days === 1) return `Tomorrow at ${time}`;
  if (days <= 6) return `${date.toLocaleDateString("en-US", { weekday: "long" })}, ${time}`;
  return `${day} at ${time}`;
}

export function formatCompletedDate(dateString) {
  if (!dateString) return "No completion date";

  const date = new Date(dateString);

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  }) + " at " +
  date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

