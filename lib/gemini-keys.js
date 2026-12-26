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

/**
 * Executes `fn` with a GoogleGenerativeAI client, automatically retrying across
 * every discovered API key when one fails.
 * 
 * It tries every key with the best model first, then with the second one.
 *
 * If all Gemini options fail, it falls back to Groq as a safety net.
 */
export async function withGeminiFallback(taskFn, options = {}) {
    const keys = getGeminiChain();
    const models = GEMINI_MODELS;
    const errors = [];

    // 1. Try Gemini Chain First
    if (keys.length > 0) {
        for (const modelName of models) {
            for (const key of keys) {
                const trimmedKey = key.trim();
                if (!trimmedKey) continue;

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
                        continue;
                    } else {
                        markKeyRateLimited(trimmedKey, modelName, "try again in 24h");
                        continue;
                    }
                }
            }
        }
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


