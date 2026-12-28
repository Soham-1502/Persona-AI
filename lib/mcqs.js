// Reads the questions an AI wrote. One small mistake must not ruin the whole quiz.

export const MOST = 8;
export const FEWEST = 5;

const tidy = (value) => (typeof value === "string" || typeof value === "number" ? String(value).replace(/\s+/g, " ").trim() : "");

/** The question in its stored form, or null when it can't be used. */
function mcq(raw) {
  const question = tidy(raw?.question);
  const options = Array.isArray(raw?.options) ? raw.options.map(tidy) : [];
  if (!question || options.length !== 4 || options.some((option) => !option) || new Set(options).size !== 4) return null;
  const given = tidy(raw.answer);
  // The answer is one of the options, or its letter
  const letter = /^\(?([A-D])[).:]?$/i.exec(given)?.[1];
  const answer = options.includes(given) ? given : letter && options[letter.toUpperCase().charCodeAt(0) - 65];
  if (!answer) return null;
  return { question, options, answer, explanation: tidy(raw.explanation) || "No explanation provided." };
}

/** 5 to 8 questions from a reply. Throws when fewer than 5 are good. */
export function readMcqs(reply) {
  const parsed = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
  const list = parsed.mcqs || parsed.questions;
  const good = (Array.isArray(list) ? list : []).map(mcq).filter(Boolean);
  if (good.length < FEWEST) throw new Error(`Only ${good.length} good questions`);
  return good.slice(0, MOST);
}
