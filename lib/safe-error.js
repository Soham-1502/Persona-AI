/**
 * Turns an error into text that is safe to log. Errors can quote what a person wrote: AI services
 * return the reply they rejected, and databases the values they refused.
 */
const DATABASE_ERRORS = /^(Mongo|Mongoose|BSON)|^(Validation|Validator|Cast|StrictMode|DocumentNotFound|Version|ParallelSave)Error$/;

const hideEmails = (text) => text.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]");
// A service may repeat the key it was given. Very short values are left, or ordinary words would vanish.
const hideKeys = (text) =>
  Object.entries(process.env)
    .filter(([name, value]) => /KEY|SECRET|PASS|TOKEN/.test(name) && value?.length >= 8)
    .reduce((clean, [, value]) => clean.replaceAll(value, "[key]"), text);

const short = (text) => hideEmails(hideKeys(String(text ?? "")).split("\n")[0].slice(0, 200));

export function safeError(error) {
  if (!(error instanceof Object)) return short(error);
  if (error instanceof AggregateError) return error.errors.map(safeError).join(" | ");

  if (DATABASE_ERRORS.test(error.name)) {
    const fields = Object.keys(error.keyPattern ?? error.keyValue ?? error.errors ?? {});
    if (error.path) fields.push(error.path);
    return [error.name, error.code, fields.length && `fields: ${fields.join(", ")}`].filter(Boolean).join(" ");
  }

  const message = String(error.message ?? "");
  // Gemini: "... [429 Too Many Requests] the service's message [details]"
  if (message.startsWith("[GoogleGenerativeAI")) {
    const reason = message.match(/\[\d{3} [^\]]*\]\s*([^[\n]*)/)?.[1];
    return ["GoogleGenerativeAI", error.status, short(reason)].filter(Boolean).join(" ");
  }
  // Groq and OpenAI keep the whole reply on the error, and Groq also puts it in the message
  if (error.error !== undefined || "headers" in error) {
    const body = error.error?.error ?? error.error;
    const reason = body?.message ?? (error.status ? "" : message);
    return [error.name, error.status, body?.code, short(reason)].filter(Boolean).join(" ");
  }
  // A failed JSON.parse quotes the text it was given
  if (error.name === "SyntaxError") return "SyntaxError: text that could not be read";

  return hideEmails(hideKeys(error.stack || message || String(error)));
}
