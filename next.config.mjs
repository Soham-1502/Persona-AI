const isDev = process.env.NODE_ENV === "development";

// What pages may load: this site and the services it uses. A new outside service must be added here.
const GOOGLE_SIGN_IN = "https://accounts.google.com/gsi/";
const FACE_TRACKING = "https://cdn.jsdelivr.net/npm/@mediapipe/"; // Confidence Coach
const FACE_MODELS = "https://storage.googleapis.com/mediapipe-models/";

const contentSecurityPolicy = Object.entries({
  "default-src": ["'self'"],
  // 'unsafe-inline': Next.js writes scripts into the pages it builds in advance
  "script-src": [
    "'self'",
    "'unsafe-inline'",
    "'wasm-unsafe-eval'", // face tracking and the 3D mentor
    isDev && "'unsafe-eval'",
    `${GOOGLE_SIGN_IN}client`,
    "https://www.youtube.com",
    FACE_TRACKING,
  ],
  "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", `${GOOGLE_SIGN_IN}style`],
  "font-src": ["'self'", "data:", "https://fonts.gstatic.com"],
  // Profile pictures can be any https address
  "img-src": ["'self'", "data:", "blob:", "https:"],
  "media-src": ["'self'", "data:", "blob:"],
  "connect-src": ["'self'", "data:", "blob:", isDev && "ws:", GOOGLE_SIGN_IN, FACE_TRACKING, FACE_MODELS],
  "frame-src": [GOOGLE_SIGN_IN, "https://www.youtube.com", "https://www.youtube-nocookie.com"],
  "worker-src": ["'self'", "blob:"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
})
  .map(([name, sources]) => `${name} ${sources.filter(Boolean).join(" ")}`)
  .join("; ");

const securityHeaders = Object.entries({
  "Content-Security-Policy": contentSecurityPolicy,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin", // YouTube needs the site's address
  "Permissions-Policy": "camera=(self), microphone=(self), geolocation=()",
  "Strict-Transport-Security": "max-age=63072000",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups", // the Google sign-in window
}).map(([key, value]) => ({ key, value }));

/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  reactCompiler: true,
  serverExternalPackages: ["groq-sdk"],
  // Stops `next dev` from adding an AGENTS.md file to the project
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The list of categories is now the skill galaxy itself
  redirects: async () => [{ source: "/micro-learning/categories", destination: "/micro-learning", permanent: true }],
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
};

export default nextConfig;
