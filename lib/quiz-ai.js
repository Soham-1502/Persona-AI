/**
 * Asks the AI services one after another, so that only one of them is paid for each question:
 * Groq, then Gemini, then OpenAI. A service without a key is skipped.
 */
import OpenAI from "openai";
import { getGeminiChain, getGroqChain, runGroqAction } from "@/lib/ai-handler";
import { GROQ_THINKING, OPENAI_MODEL } from "@/lib/ai-models";
import { withGeminiFallback } from "@/lib/gemini-keys";
import { safeError } from "@/lib/safe-error";

export const quizAiLimits = { callMs: 8000, totalMs: 20000 };

const messages = (system, prompt) => [
  ...(system ? [{ role: "system", content: system }] : []),
  { role: "user", content: prompt },
];

const services = [
  {
    name: "Groq",
    hasKey: () => getGroqChain().length > 0,
    ask: (prompt, temperature, run, { system, maxTokens }) =>
      runGroqAction(
        (groq, model) =>
          run(async (signal) => {
            const completion = await groq.chat.completions.create(
              {
                messages: messages(system, prompt),
                model,
                temperature,
                ...GROQ_THINKING,
                ...(maxTokens && { max_tokens: maxTokens, response_format: { type: "json_object" } }),
              },
              { signal },
            );
            return completion.choices[0]?.message?.content;
          }),
        { signal: run.stop },
      ),
  },
  {
    name: "Gemini",
    hasKey: () => getGeminiChain().length > 0,
    ask: (prompt, temperature, run, { system }) =>
      withGeminiFallback(
        (client, modelName) =>
          run(async (signal) => {
            const model = client.getGenerativeModel({ model: modelName, ...(system && { systemInstruction: system }) });
            const result = await model.generateContent(prompt, { signal });
            return result.response.text();
          }),
        { groqFallback: false, signal: run.stop },
      ),
  },
  {
    name: "OpenAI",
    hasKey: () => Boolean(process.env.OPENAI_API_KEY),
    ask: (prompt, temperature, run, { system }) =>
      run(async (signal) => {
        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0 });
        // No temperature: newer OpenAI models refuse it
        const completion = await openai.chat.completions.create(
          { messages: messages(system, prompt), model: OPENAI_MODEL, response_format: { type: "json_object" } },
          { signal },
        );
        return completion.choices[0]?.message?.content;
      }),
  },
];

/**
 * Makes `run` for one service. It limits the time of each call. A service that was too slow once
 * gets no more keys or models: `run.stop` is then aborted, and the next service has its turn.
 */
function caller(deadline, callMs) {
  const slow = new AbortController();
  const run = async (call) => {
    const timeout = AbortSignal.timeout(callMs);
    try {
      return await call(AbortSignal.any([deadline, timeout]));
    } catch (error) {
      if (timeout.aborted || deadline.aborted) slow.abort();
      throw error;
    }
  };
  run.stop = AbortSignal.any([deadline, slow.signal]);
  return run;
}

/**
 * Returns `read(reply)` for the first reply that `read` accepts. `read` throws for an unusable
 * reply, and then the next service is tried. `system` holds instructions apart from the prompt,
 * `maxTokens` asks for a long JSON reply, and `limits` allows more time than a single question needs.
 */
export async function askQuizAi(prompt, { temperature, read, system, maxTokens, limits = quizAiLimits }) {
  const deadline = AbortSignal.timeout(limits.totalMs);
  const errors = [];
  for (const service of services) {
    if (deadline.aborted) break;
    if (!service.hasKey()) continue;
    try {
      const reply = await service.ask(prompt, temperature, caller(deadline, limits.callMs), { system, maxTokens });
      if (!reply) throw new Error(`${service.name} sent an empty reply`);
      return read(reply);
    } catch (error) {
      console.warn(`${service.name} gave no usable reply:`, safeError(error));
      errors.push(error);
    }
  }
  throw new AggregateError(errors, "No AI service gave a usable reply");
}
