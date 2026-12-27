// Checks on the project's files. They need no database.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const sources = ["app", "lib", "models", "services"].flatMap((folder) =>
  readdirSync(new URL(folder, root), { recursive: true })
    .filter((file) => /\.jsx?$/.test(file))
    .map((file) => `${folder}/${file.replaceAll("\\", "/")}`),
);

test("every environment variable is explained in .env.example", () => {
  const example = read(".env.example");
  // NODE_ENV is set by Next.js and VERCEL by Vercel, and the price IDs belong to the hidden pricing section
  const ignored = /^(NODE_ENV|VERCEL$|NEXT_PUBLIC_(PLUS|PRO)_)/;
  for (const file of sources) {
    for (const [, name] of read(file).matchAll(/process\.env\.([A-Z_0-9]+)/g)) {
      if (ignored.test(name)) continue;
      assert.match(example, new RegExp(`^${name}=`, "m"), `${name} (used in ${file}) is missing in .env.example`);
    }
  }
});

test("secrets are never given a name that sends them to the browser", () => {
  for (const file of sources) assert.doesNotMatch(read(file), /NEXT_PUBLIC_\w*(YOUTUBE|SECRET|PRIVATE|GROQ|GEMINI)/, file);
});

test("the face tracking files match the installed version", () => {
  const { dependencies } = JSON.parse(read("package.json"));
  const [, version] = read("app/components/confidence-coach/MediaPipeAnalyzer.js").match(/MEDIAPIPE_VERSION = '([\d.]+)'/);
  assert.equal(version, dependencies["@mediapipe/tasks-vision"]);
});

test("the question bank is only used on the server", () => {
  for (const file of sources.filter((name) => !name.startsWith("app/api/"))) {
    assert.ok(!read(file).includes("question-bank"), `${file} would show the answers in the browser`);
  }
});

test("no model that its maker shut down is still named", () => {
  const old = /llama-3|gemini-[12]\.|gpt-3\.5|gpt-4/;
  for (const file of sources.filter((name) => /^(app|lib)\//.test(name))) assert.doesNotMatch(read(file), old, file);
});

test("the layouts around the pages hold the only <main>", () => {
  const holders = sources.filter((name) => name.startsWith("app/") && /^(?!\s*\/\/).*<main\b/m.test(read(name)));
  assert.deepEqual(holders.sort(), ["app/components/shared/provider/providers.jsx", "app/components/shared/sidebar/sidebar-layout.js"]);
});

test("every page has its own browser title", () => {
  const hasTitle = (file) => sources.includes(file) && /export (const metadata|async function generateMetadata)/.test(read(file));
  // The landing page keeps the name of the app
  for (const page of sources.filter((name) => /^app\/.*\/page\.jsx$/.test(name) && name !== "app/(landing)/page.jsx")) {
    assert.ok(hasTitle(page) || hasTitle(page.replace(/page\.jsx$/, "layout.jsx")), `${page} has no title`);
  }
});

test("the chat buttons don't wait for the mouse", () => {
  for (const file of ["app/social-mentor/page.jsx", "app/components/socialmentor/ChatInterface/ChatInterface.jsx"]) {
    assert.doesNotMatch(read(file), /opacity-0/, file);
  }
});

test("speech uses no hidden Google or Microsoft address", () => {
  for (const file of [...sources, "package.json", "package-lock.json", "README.md", "docs/pricing.md"]) {
    assert.doesNotMatch(read(file), /translate\.google|speech\.platform\.bing|google-tts-api/, file);
  }
});

test("every image named in the code exists", () => {
  const styles = ["app/globals.css", "app/micro-learning/micro-learning.css", "public/sw.js", "assets/assets.js"];
  for (const file of [...sources, ...styles]) {
    // An @supports line only asks what the browser can do, with a made-up file
    const text = read(file).replace(/@supports.*/g, "");
    // Addresses under public/, such as "/images/noise.png"
    for (const [, path] of text.matchAll(/(?<=["'`(])(\/(?!\/)[^"'`()?]+\.(?:png|jpe?g|svg|webp|gif|ico))(?=["'`)?])/g)) {
      // Next.js serves the icon from app/
      const stored = path === "/favicon.ico" ? "app/favicon.ico" : `public${path}`;
      assert.ok(existsSync(new URL(stored, root)), `${path} (named in ${file}) does not exist`);
    }
    // Files imported next to the code
    for (const [, path] of text.matchAll(/from ["'](\.[^"']+\.(?:png|jpe?g|svg|webp|gif))["']/g)) {
      assert.ok(existsSync(new URL(path, new URL(file, root))), `${path} (imported in ${file}) does not exist`);
    }
  }
});

test("both scheduled jobs are set up, and their routes answer GET", () => {
  const config = JSON.parse(read("vercel.json"));
  assert.equal(config.crons, undefined); // the same job would run twice
  const jobs = Object.values(config.schedules).map(({ path, schedule, requestMethod }) => [path, schedule, requestMethod]);
  assert.deepEqual(jobs, [
    ["/api/cron/daily", "30 2 * * *", "GET"],
    ["/api/cron/reminders", "*/15 * * * *", "GET"],
  ]);
  for (const [path] of jobs) assert.match(read(`app${path}/route.js`), /export const GET/);
});

test("GitHub checks the lint rules, and the warnings can't grow", () => {
  assert.match(read(".github/workflows/test.yml"), /npm run lint -- --max-warnings=\d+/);
  assert.doesNotMatch(read("eslint.config.mjs"), /"off"/);
});
