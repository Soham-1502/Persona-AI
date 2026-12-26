const OPENING = "(?:(?:um+|uh+|hm+|ok|okay|well|sorry|please|no) )*";
const OBJECT = "(?: (?:this|that|it|the answer|(?:the|this|that) (?:one|question)|(?:about )?(?:this|that|it)))?";
const SKIP = new RegExp(
  `^${OPENING}(?:` +
    [
      `(?:i )?(?:really |honestly )?(?:dont|do not) know${OBJECT}`,
      "(?:i have )?no (?:idea|clue)",
      `(?:im |i am )?not (?:really |so )?sure${OBJECT}`,
      `(?:i |ill |i will |lets |can i |can we |i want to )?(?:skip|pass)${OBJECT}`,
    ].join("|") +
    ")(?: (?:please|sorry|thanks|thank you))?$",
);

/**
 * True when the whole answer is a request to skip, like "skip this one" or "I don't know".
 * An answer that only contains such a word, like "a compass", is a real answer.
 */
export function isSkipRequest(answer) {
  const words = String(answer)
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return SKIP.test(words);
}
