// Runs in the browser before the app. See lib/browser-errors.js.
import { reportBrowserError } from "./lib/browser-errors";

window.addEventListener("error", (event) => {
  reportBrowserError(event.error, { message: event.message, file: event.filename });
});
window.addEventListener("unhandledrejection", (event) => reportBrowserError(event.reason));
