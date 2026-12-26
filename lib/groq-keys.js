/**
 * groq-keys.js
 *
 * Convenience re-export of the universal Groq key utilities.
 * The source of truth lives in lib/ai-handler.js (getGroqChain).
 *
 * Usage:
 *   import { getGroqKeys, withGroqFallback } from '@/lib/groq-keys';
 *
 * Adding a new key: just add any var starting with GROQ_API_KEY to .env:
 *   GROQ_API_KEY_5=gsk_...
 *   GROQ_API_KEY_TEAM=gsk_...
 *   (any suffix works, unlimited keys)
 */

import Groq from 'groq-sdk';
import { getGroqChain } from '@/lib/ai-handler';
import { isModelGone } from '@/lib/ai-models';
import { safeError } from '@/lib/safe-error';

/**
 * Returns all Groq API keys found in process.env.
 * @returns {string[]}
 */
export function getGroqKeys() {
    return getGroqChain();
}

/**
 * Executes `fn` with a Groq client, automatically retrying across
 * every discovered API key when one fails.
 *
 * @template T
 * @param {(groqClient: import('groq-sdk').Groq, model?: string) => Promise<T>} fn
 * @param {{ fallbackMessage?: string, models?: string[] }} [options] With `models`, every key is tried
 *   with the first model, then with the next one. `fn` gets the model to use.
 * @returns {Promise<T>}
 */
export async function withGroqFallback(fn, options = {}) {
    const keys = getGroqChain();

    if (keys.length === 0) {
        throw new Error('No GROQ_API_KEY entries found in environment variables.');
    }

    let lastError = null;
    for (const model of options.models ?? [undefined]) {
        for (const key of keys) {
            try {
                const groqClient = new Groq({ apiKey: key });
                return await fn(groqClient, model);
            } catch (err) {
                console.warn(`⚠️ Groq key ${keys.indexOf(key) + 1} failed${model ? ` (${model})` : ''}: ${safeError(err)}`);
                lastError = err;
                if (model && isModelGone(err)) break;
            }
        }
    }

    throw new Error(
        options.fallbackMessage ||
        `All ${keys.length} Groq API key(s) failed. Last error: ${safeError(lastError)}`
    );
}
