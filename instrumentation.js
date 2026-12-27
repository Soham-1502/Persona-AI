// Next.js calls this for errors that nothing caught, such as a page that fails on the server.
// Errors in the app's routes are reported by route() in lib/api.js.
export async function onRequestError(error, request, context) {
  if (process.env.NEXT_RUNTIME !== "nodejs" || error?.reported) return;
  const { reportError } = await import("./lib/report-error.js");
  // "/app/(landing)/u/[username]/page" becomes "/u/[username]": the pattern, never the real address
  const place = context.routePath.replace(/^\/app(?=\/)|\/\([^/]*\)|\/(page|route|layout)$/g, "") || "/";
  await reportError(place, error);
}
