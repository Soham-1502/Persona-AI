/**
 * gemini-keys.js
 *
 * Universal Gemini API key collector.
 *
 * Automatically discovers EVERY env var whose name starts with "GEMINI_API_KEY"
 */

import { GoogleGenerativeAI } from "@google/generative-ai";
import { getGeminiChain, isKeyRateLimited, markKeyRateLimited, runGroqAction } from '@/lib/ai-handler';
import { GEMINI_MODELS, GROQ_THINKING } from '@/lib/ai-models';
import { safeError } from '@/lib/safe-error';

/**
 * Returns all Gemini API keys found in process.env.
 * @returns {string[]}
 */
export function getGeminiKeys() {
    return getGeminiChain();
}

// A refused key or a missing model. Google answers an unknown key with status 400.
const isRefused = (error) => [401, 403, 404].includes(error.status) || /API_KEY_INVALID|API key not valid/i.test(error.message);

/**
 * Executes `fn` with a GoogleGenerativeAI client, automatically retrying across
 * every discovered API key when one fails.
 * 
 * It tries every key with the best model first, then with the second one.
 *
 * If all Gemini options fail, it falls back to Groq as a safety net, unless `groqFallback` is false.
 * When `signal` is aborted, no more keys or models are tried.
 * `models` replaces the usual list, and `isRefused` says which errors block a key for a day.
 */
export async function withGeminiFallback(taskFn, options = {}) {
    const keys = getGeminiChain();
    const models = options.models ?? GEMINI_MODELS;
    const errors = [];

    // 1. Try Gemini Chain First
    if (keys.length > 0) {
        for (const modelName of models) {
            for (const key of keys) {
                const trimmedKey = key.trim();
                if (!trimmedKey) continue;
                if (options.signal?.aborted) throw new Error(`Gemini ran out of time. Errors: ${errors.join(" | ")}`);

                if (isKeyRateLimited(trimmedKey, modelName)) {
                    continue;
                }

                try {
                    const genAI = new GoogleGenerativeAI(trimmedKey);
                    // Pass a third 'provider' argument so taskFn knows how to handle the client
                    return await taskFn(genAI, modelName, 'gemini');
                } catch (err) {
                    const message = err.message || "";
                    const isRateLimit = message.includes("429") || message.toLowerCase().includes("quota") || message.toLowerCase().includes("rate limit");
                    
                    console.warn(`⚠️ Gemini key ${keys.indexOf(key) + 1} failed (${modelName}): ${safeError(err)}`);
                    errors.push(`Gemini ${modelName}: ${safeError(err)}`);

                    if (isRateLimit) {
                        markKeyRateLimited(trimmedKey, modelName, message);
                    } else if ((options.isRefused ?? isRefused)(err)) {
                        // A timeout or a server error says nothing about the key, so only these block it
                        markKeyRateLimited(trimmedKey, modelName, "try again in 24h");
                    }
                }
            }
        }
    }

    if (options.groqFallback === false) {
        throw new Error(options.fallbackMessage || `All Gemini options exhausted. Errors: ${errors.join(" | ")}`);
    }

    // 2. Secondary Fallback: Groq (Llama)
    console.log("📡 All Gemini options exhausted. Attempting Groq secondary fallback...");
    try {
        return await runGroqAction(async (groq, modelName) => {
            // Adapt the Gemini-style taskFn to Groq
            // We pass the groq instance as the first arg and modelName as second
            return await taskFn(groq, modelName, 'groq');
        });
    } catch (groqErr) {
        errors.push(`Groq Fallback: ${groqErr.message}`);
    }

    throw new Error(
        options.fallbackMessage ||
        `All Gemini and Groq options exhausted. Last error: ${errors[errors.length - 1]}`
    );
}


