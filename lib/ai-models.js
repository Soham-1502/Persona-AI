// Every AI model the app uses. When a maker shuts one down, change it here and run `npm run check:ai`.

export const GROQ_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]; // best first
export const [GROQ_MODEL] = GROQ_MODELS;
export const GEMINI_MODELS = ["gemini-3.6-flash", "gemini-3.1-flash-lite"];
export const OPENAI_MODEL = "gpt-6-luna";
export const WHISPER_MODEL = "whisper-large-v3";

// These Groq models think before they answer. Little thinking is enough, and it is never sent back.
export const GROQ_THINKING = { reasoning_effort: "low", include_reasoning: false };

/** The model was shut down or renamed, so no key will reach it. */
export function isModelGone(error) {
  const code = error?.code ?? error?.error?.error?.code ?? error?.error?.code;
  return error?.status === 404 || code === "model_decommissioned" ||
    (error?.status === 400 && /decommissioned/i.test(error.message));
}
