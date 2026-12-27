// Sends errors that happen in people's browsers to the site, without anything about the person.
// Nothing here may throw: a failure while reporting must never cause another report.
const MAX_PER_PAGE_LOAD = 5;
const sent = new Set();

// Not faults of this site: notices of the browser, cancelled requests and lost connections
const IGNORED =
  /^Script error\.?$|ResizeObserver|AbortError|aborted|cancell?ed|Failed to fetch|NetworkError|Load failed|network connection was lost|network error/i;
const EXTENSION = /(chrome|moz|safari|safari-web)-extension:\/\//;

/** The first line of the site's own code in the stack, without the part of an address after "?". */
function ownLine(stack, origin) {
  const line = String(stack ?? "").split("\n").find((part) => part.includes(`${origin}/`));
  return line ? line.trim().replace(origin, "").replace(/\?[^\s:)]*/g, "") : "";
}

export function reportBrowserError(error, { message, file } = {}) {
  try {
    if (sent.size >= MAX_PER_PAGE_LOAD) return;
    const isError = typeof error?.message === "string";
    const name = String((isError && error.name) || "Error");
    // Something else than an Error can hold anything, so it isn't sent
    let text = isError ? error.message : String(message ?? "A value that is not an error");
    if (IGNORED.test(`${name} ${text}`) || EXTENSION.test(`${error?.stack} ${file} ${text}`)) return;
    if (name === "SyntaxError") text = ""; // it can quote what it was reading

    const key = `${name} ${text}`;
    if (sent.has(key)) return;
    sent.add(key);
    fetch("/api/errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        name: name.slice(0, 100),
        message: text.slice(0, 500),
        path: window.location.pathname.slice(0, 300),
        line: ownLine(error?.stack, window.location.origin).slice(0, 300),
      }),
    }).catch(() => {});
  } catch { /* reporting is an extra */ }
}
