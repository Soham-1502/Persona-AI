import Groq from "groq-sdk";
import { GROQ_MODELS, isModelGone } from "@/lib/ai-models";
import { safeError } from "@/lib/safe-error";

// Global cache to remember rate-limited keys to instantly skip them
const rateLimitCache = new Map();

export function isKeyRateLimited(key, model) {
    const cacheKey = `${key}:${model}`;
    const limitUntil = rateLimitCache.get(cacheKey);
    if (!limitUntil) return false;

    if (Date.now() > limitUntil) {
        rateLimitCache.delete(cacheKey);
        return false;
    }
    return true; // Still rate limited!
}

export function markKeyRateLimited(key, model, errorMessage) {
    const cacheKey = `${key}:${model}`;
    let retryAfterSeconds = 60; // default 1 minute

    // Parse "Please try again in 43m14.592s" or "Please retry in 54s"
    const match = errorMessage.match(/(?:try again|retry) in (?:(\d+)h)?(.*?)?(?:(\d+)m)?(.*?)?(?:([\d.]+)s)?/i);
    if (match) {
        // More robust extraction just in case
        const timeStr = errorMessage.match(/(?:try again|retry) in (.*?s)/i)?.[1] || "";
        let totalSeconds = 0;

        const hMatch = timeStr.match(/(\d+)h/i);
        const mMatch = timeStr.match(/(\d+)m/i);
        const sMatch = timeStr.match(/([\d.]+)s/i);

        if (hMatch) totalSeconds += parseInt(hMatch[1], 10) * 3600;
        if (mMatch) totalSeconds += parseInt(mMatch[1], 10) * 60;
        if (sMatch) totalSeconds += parseFloat(sMatch[1]);

        if (totalSeconds > 0) {
            retryAfterSeconds = totalSeconds;
        }
    }

    if (!retryAfterSeconds || retryAfterSeconds <= 0) {
        retryAfterSeconds = 60; // Safe ultimate fallback
    }

    console.log(`⏱️ Skipping an AI key for ${model}: rate limited for ${retryAfterSeconds} seconds.`);
    rateLimitCache.set(cacheKey, Date.now() + (retryAfterSeconds * 1000));
}

/**
 * Returns an array of all Groq API keys found in process.env.
 *
 * Automatically discovers EVERY env var whose name starts with "GROQ_API_KEY"
 * (case-insensitive). Add as many as you want to .env — they'll be picked up:
 *
 *   GROQ_API_KEY=...
 *   GROQ_API_KEY_1=...
 *   GROQ_API_KEY_2=...
 *   GROQ_API_KEY_SUB_1=...
 *   GROQ_API_KEY_REGULAR=...
 *   ...any suffix works
 */
export function getGroqChain() {
    const pattern = /^GROQ_API_KEY/i;
    const seen = new Set();
    const keys = [];

    for (const [name, value] of Object.entries(process.env)) {
        if (
            pattern.test(name) &&
            value &&
            typeof value === 'string' &&
            value.trim().length > 20 &&
            !value.toLowerCase().includes('your') &&
            !seen.has(value.trim())
        ) {
            seen.add(value.trim());
            keys.push(value.trim());
        }
    }

    return keys;
}

/**
 * Returns an array of all Gemini API keys found in process.env.
 * Automatically discovers EVERY env var whose name starts with "GEMINI_API_KEY"
 * (case-insensitive).
 */
export function getGeminiChain() {
    const pattern = /^GEMINI_API_KEY/i;
    const seen = new Set();
    const keys = [];

    for (const [name, value] of Object.entries(process.env)) {
        if (
            pattern.test(name) &&
            value &&
            typeof value === 'string' &&
            value.trim().length > 20 &&
            !value.toLowerCase().includes('your') &&
            !seen.has(value.trim())
        ) {
            seen.add(value.trim());
            keys.push(value.trim());
        }
    }

    return keys;
}

/**
 * Runs an async task with Groq, automatically falling back through the key chain if a rate limit is hit.
 * @param {Function} taskFn - The task to run, receives a groq instance. e.g. (groq) => groq.chat.completions.create(...)
 * @param {{ signal?: AbortSignal }} [options] When the signal is aborted, no more keys or models are tried.
 * @returns {Promise<any>}
 */
export async function runGroqAction(taskFn, { signal } = {}) {
    const keys = getGroqChain();
    const errors = [];
    const models = GROQ_MODELS;

    // We want to try the best model first across all keys.
    // If a key hits a rate limit (429), we immediately switch to the next key for the SAME model,
    // which is the fastest way to bypass a per-key rate limit.
    for (let m = 0; m < models.length; m++) {
        const model = models[m];

        for (let i = 0; i < keys.length; i++) {
            if (signal?.aborted) throw new Error(`Groq ran out of time. Errors: ${errors.join(" | ")}`);
            const key = keys[i].trim();
            if (!key || key.includes(" ")) continue;

            if (isKeyRateLimited(key, model)) {
                // Instantly skip this key if we know it's currently exhausted
                continue;
            }

            const groq = new Groq({ apiKey: key, maxRetries: 0 });
            const keyLabel = i === 0 ? "Regular" : `Substitute ${i}`;

            try {
                // If it succeeds, return the result immediately
                return await taskFn(groq, model);
            } catch (error) {
                const status = error.status || error.response?.status;
                const message = error.message || "";

                const isRateLimit = status === 429 || message.toLowerCase().includes("rate limit");
                const isDecommissioned = isModelGone(error);
                const isAuthError = status === 401;

                const errorMsg = `[Groq ${keyLabel} | ${model}] failed: ${safeError(error)}`;
                errors.push(errorMsg);

                if (isRateLimit) {
                    console.warn(`⚠️ ${errorMsg} -> Marking as Exhausted & Switching to NEXT KEY...`);
                    markKeyRateLimited(key, model, message);
                    continue;
                } else if (isAuthError) {
                    console.warn(`⚠️ ${errorMsg} -> Auth Error. Skipping key globally...`);
                    models.forEach(m => markKeyRateLimited(key, m, "try again in 24h")); // Skip invalid keys completely for all models
                    continue;
                } else if (isDecommissioned) {
                    console.warn(`⚠️ ${errorMsg} -> Model is gone. Switching to NEXT MODEL...`);
                    // Break the inner loop to skip remaining keys for this dead model
                    break;
                } else {
                    console.warn(`⚠️ ${errorMsg} -> Unknown error. Trying NEXT KEY...`);
                    // For other errors (500, etc), trying another key is safest
                    continue;
                }
            }
        }
    }

    throw new Error(`All Groq keys and models exhausted. Errors: ${errors.join(" | ")}`);
}
