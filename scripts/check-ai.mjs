// `npm run check:ai`: asks every AI model the app uses one short question, with the keys in .env.local.
// It prints "works" or why not, and never a key.
import { GoogleGenerativeAI } from "@google/generative-ai";
import Groq, { toFile } from "groq-sdk";
import OpenAI from "openai";
import {
  GEMINI_MODELS, GROQ_MODELS, GROQ_THINKING, OPENAI_MODEL, WHISPER_MODEL,
} from "../lib/ai-models.js";

try {
  process.loadEnvFile(".env.local");
} catch {
  console.log("No .env.local file, so only the variables already set are used.");
}

const keysNamed = (prefix) => [
  ...new Set(
    Object.entries(process.env)
      .filter(([name, value]) => name.toUpperCase().startsWith(prefix) && value?.trim())
      .map(([, value]) => value.trim()),
  ),
];

const question = [{ role: "user", content: "Answer with the word OK." }];
const limit = { timeout: 30_000, maxRetries: 0 };

// Half a second of silence, as a WAV file
function silence() {
  const data = Buffer.alloc(16000);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const groq = (model) => (apiKey) =>
  new Groq({ apiKey, ...limit }).chat.completions.create({ messages: question, model, ...GROQ_THINKING });

const checks = [
  ...GROQ_MODELS.map((model) => ["GROQ_API_KEY", model, groq(model)]),
  ["GROQ_API_KEY", WHISPER_MODEL, async (apiKey) =>
    new Groq({ apiKey, ...limit }).audio.transcriptions.create({
      file: await toFile(silence(), "silence.wav"),
      model: WHISPER_MODEL,
    })],
  ...GEMINI_MODELS.map((model) => ["GEMINI_API_KEY", model, (key) =>
    new GoogleGenerativeAI(key).getGenerativeModel({ model }).generateContent("Answer with the word OK.", { timeout: limit.timeout })]),
  ["OPENAI_API_KEY", OPENAI_MODEL, (apiKey) =>
    new OpenAI({ apiKey, ...limit }).chat.completions.create({ messages: question, model: OPENAI_MODEL })],
];

// Services quote keys in some messages, so only the status and the code are printed
function reason(error) {
  const code = error.code ?? error.error?.error?.code ?? error.error?.code;
  if ([401, 403].includes(error.status) || /API key not valid/i.test(error.message)) return "the key was refused";
  if (error.status === 404 || code === "model_decommissioned") return "the model is not available";
  if (error.status === 429) return "the limit for this key is used up";
  if (error.status) return `error ${error.status}${typeof code === "string" ? ` (${code})` : ""}`;
  return /abort|time/i.test(`${error.name} ${error.message}`) ? "no answer in time" : "the service could not be reached";
}

let failed = 0;
for (const [prefix, model, ask] of checks) {
  const keys = keysNamed(prefix);
  if (!keys.length) {
    console.log(`${model}: no ${prefix}, not checked`);
    continue;
  }
  const problems = [];
  for (const key of keys) {
    try {
      await ask(key);
      problems.length = 0;
      break;
    } catch (error) {
      problems.push(reason(error));
    }
  }
  if (problems.length) failed++;
  console.log(`${model}: ${problems.length ? [...new Set(problems)].join(", ") : "works"}`);
}
process.exitCode = failed ? 1 : 0;
