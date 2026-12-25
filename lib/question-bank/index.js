import easy from "./easy.json";
import hard from "./hard.json";
import medium from "./medium.json";

const BANK = { easy, medium, hard };

const words = (text) => String(text || "").toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/**
 * A stored question for when no AI service answers. Prefers one about the topic that
 * the user hasn't seen. Server only: importing this in a page would reveal the answers.
 */
export function bankQuestion(topic, difficulty, seenQuestions) {
  const seen = new Set(Array.isArray(seenQuestions) ? seenQuestions : []);
  const all = BANK[difficulty];
  const unseen = all.filter((q) => !seen.has(q.question));
  const pool = unseen.length ? unseen : all;

  const wanted = new Set(words(topic));
  const sameSubject = (q) => words(q.domain).every((w) => wanted.has(w));
  const sharesTopic = (q) => words(q.topic).some((w) => wanted.has(w));
  // The whole subject name must match, so "science" does not pick "Social Science"
  const closeness = (q) => (sameSubject(q) ? 2 : 0) + (sharesTopic(q) ? 1 : 0);
  const best = Math.max(...pool.map(closeness));
  return pick(pool.filter((q) => closeness(q) === best));
}
