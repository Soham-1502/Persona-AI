// Runs every tests/*.test.mjs, or only the names given: npm test -- quiz reminders
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { run } from "node:test";
import { spec } from "node:test/reporters";

const wanted = process.argv.slice(2);
const files = readdirSync(new URL(".", import.meta.url))
  .filter((name) => name.endsWith(".test.mjs"))
  .filter((name) => !wanted.length || wanted.some((w) => name.startsWith(w)))
  .map((name) => fileURLToPath(new URL(name, import.meta.url)));

run({ files, concurrency: 4 })
  .on("test:fail", () => (process.exitCode = 1))
  .compose(spec)
  .pipe(process.stdout);
