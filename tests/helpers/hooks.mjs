// Lets Node run the app's files directly: understands "@/", and swaps outside services for stand-ins
import { existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const STAND_INS = { nodemailer: "./nodemailer.mjs", "groq-sdk": "./groq.mjs", "web-push": "./web-push.mjs" };

const isOurs = (url) => url.startsWith(pathToFileURL(root).href) && !url.includes("/node_modules/");
const findFile = (path) =>
  [path, `${path}.js`, `${path}/index.js`].find((file) => existsSync(file) && statSync(file).isFile());

export function resolve(specifier, context, next) {
  if (STAND_INS[specifier]) return next(new URL(STAND_INS[specifier], import.meta.url).href, context);
  if (specifier === "next/server") return next(new URL("./next-server.mjs", import.meta.url).href, context);
  if (specifier.startsWith("@/")) return next(pathToFileURL(findFile(root + specifier.slice(2))).href, context);
  return next(specifier, context);
}

export function load(url, context, next) {
  if (!isOurs(url)) return next(url, context);
  if (url.endsWith(".json")) {
    const source = `export default ${readFileSync(new URL(url), "utf8")}`;
    return { format: "module", shortCircuit: true, source };
  }
  return next(url, { ...context, format: "module" });
}
