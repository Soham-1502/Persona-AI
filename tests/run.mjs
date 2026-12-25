// Runs every tests/*.test.mjs, or only the names given: npm test -- quiz reminders
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { run } from "node:test";
import { spec } from "node:test/reporters";
import { MongoBinary } from "mongodb-memory-server-core";

const wanted = process.argv.slice(2);
const files = readdirSync(new URL(".", import.meta.url))
  .filter((name) => name.endsWith(".test.mjs"))
  .filter((name) => !wanted.length || wanted.some((w) => name.startsWith(w)))
  .map((name) => fileURLToPath(new URL(name, import.meta.url)));

// The first run downloads MongoDB. Done once here, so that test files running side by side don't all try.
process.env.MONGOMS_SYSTEM_BINARY ??= await MongoBinary.getPath();

run({ files, concurrency: 4 })
  .on("test:fail", () => (process.exitCode = 1))
  .compose(spec)
  .pipe(process.stdout);
