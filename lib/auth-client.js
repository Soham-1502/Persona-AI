/**
 * The login in the browser. The token itself is in a cookie that scripts can't read; only the
 * user's name details and the time the login ends are stored here.
 * Contains NO server-side dependencies (mongoose, jwt, etc.)
 */

// Logins were kept here before, where any script could read them
if (typeof window !== "undefined") {
  try {
    localStorage.removeItem("token");
    localStorage.removeItem("authToken");
  } catch {
    // storage is turned off
  }
}

/**
 * Check if user is logged in and the login has not ended
 */
export function isAuthenticated() {
  if (typeof window === "undefined") return false;

  try {
    if (!localStorage.getItem("user")) return false;
    if (!(Number(localStorage.getItem("expiresAt")) > Date.now())) {
      clearAuth();
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Get current user from localStorage
 */
export function getCurrentUser() {
  if (typeof window === "undefined") return null;

  try {
    const userStr = localStorage.getItem("user");
    return userStr ? JSON.parse(userStr) : null;
  } catch {
    return null;
  }
}

/**
 * fetch() for the app's own routes. The browser adds the login cookie. When the server says the
 * login has ended, for example after a password reset on another device, this goes to the login page.
 */
export async function authFetch(url, options) {
  const response = await fetch(url, options);
  if (response.status === 401 && getCurrentUser()) {
    clearAuth();
    window.location.replace("/login");
  }
  return response;
}

/** Ends the login on the server, which removes the cookie. Returns false if that failed. */
export async function logout() {
  try {
    return (await fetch("/api/auth/logout", { method: "POST" })).ok;
  } catch {
    return false;
  }
}

/**
 * Clear all auth data
 */
export function clearAuth() {
  if (typeof window === "undefined") return;

  try {
    localStorage.removeItem("user");
    localStorage.removeItem("expiresAt");
  } catch (error) {
    console.error("Error clearing auth:", error);
  }
}

/**
 * Removes the user's data from this browser. On logout, the theme, transcripts, the list of
 * seen questions and any notes that are not in the account yet are kept.
 */
export function clearLocalData({ everything = false } = {}) {
  const kept = ["persona-ai-theme", "transcript_", "quiz_seen_", "video-notes-"];
  for (const key of Object.keys(localStorage)) {
    if (everything || !kept.some((prefix) => key.startsWith(prefix))) localStorage.removeItem(key);
  }
  sessionStorage.clear();
}

/**
 * Set auth data, from the answer of a successful login
 */
export function setAuth({ user, expiresAt }) {
  if (typeof window === "undefined") return;

  try {
    localStorage.setItem("user", JSON.stringify(user));
    localStorage.setItem("expiresAt", String(expiresAt));
  } catch (error) {
    console.error("Error setting auth:", error);
  }
}
