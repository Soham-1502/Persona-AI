// Picks what the AI gets to read of a video's transcript. Long videos don't fit in one request
// (Groq's published limit is 8,000 tokens a minute), so parts from the whole video are sent.

export const QUIZ_BUDGET = 12000; // characters
export const EXPLANATION_BUDGET = 14000;
export const SEPARATOR = "\n[…]\n";
const QUIZ_PARTS = 8;
const PIECE = 1000 - SEPARATOR.length;

// Words too common to show what a passage is about
const COMMON = new Set(
  `the and for that this with you your are was were have has had not but from they them their what when
  which will would can could should about into than then there here because also just like really very
  some more most other one two its it's we our how why who all any been being does did doing get got
  going know let way thing things actually basically kind lot make makes made use used using`.split(/\s+/),
);

/** Where a part that starts at `from` ends: at a space when there is one, otherwise by length. */
function endOf(text, from, max) {
  if (text.length - from <= max) return text.length;
  const space = text.lastIndexOf(" ", from + max);
  return space > from + max / 2 ? space : from + max;
}

function pieces(text) {
  const found = [];
  for (let from = 0; from < text.length; ) {
    const end = endOf(text, from, PIECE);
    found.push(text.slice(from, end).trim());
    from = end;
  }
  return found;
}

const wordsOf = (text) =>
  new Set((text.toLowerCase().match(/[\p{L}\p{M}\p{N}']{3,}/gu) ?? []).filter((word) => !COMMON.has(word)));

/** For the quiz: the start of each of 8 equal stretches of the video. A short transcript stays whole. */
export function quizParts(transcript, budget = QUIZ_BUDGET) {
  const text = transcript.replace(/\s+/g, " ").trim();
  if (text.length <= budget) return [text];
  const stretch = text.length / QUIZ_PARTS;
  const size = Math.floor(budget / QUIZ_PARTS) - SEPARATOR.length;
  return Array.from({ length: QUIZ_PARTS }, (_, i) => {
    let from = Math.floor(i * stretch);
    const space = text.indexOf(" ", from);
    if (i > 0 && text[from - 1] !== " " && space !== -1 && space - from < 100) from = space + 1;
    return text.slice(from, endOf(text, from, size)).trim();
  });
}

/**
 * For judging an explanation: half of the room for the passages that share the most words with it,
 * the rest for passages spread evenly over the video. In the video's order, none twice.
 */
export function explanationParts(transcript, explanation, budget = EXPLANATION_BUDGET) {
  const text = transcript.replace(/\s+/g, " ").trim();
  if (text.length <= budget) return [text];
  const all = pieces(text);
  const room = Math.floor(budget / (PIECE + SEPARATOR.length));
  const said = wordsOf(explanation);

  const matching = all
    .map((piece, index) => ({ index, score: [...wordsOf(piece)].filter((word) => said.has(word)).length }))
    .filter((piece) => piece.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, Math.floor(room / 2));

  const chosen = new Set(matching.map((piece) => piece.index));
  const rest = all.map((_, index) => index).filter((index) => !chosen.has(index));
  const spread = Math.min(room - chosen.size, rest.length);
  for (let i = 0; i < spread; i++) chosen.add(rest[Math.round((i * (rest.length - 1)) / (spread - 1 || 1))]);

  return [...chosen].sort((a, b) => a - b).map((index) => all[index]);
}
