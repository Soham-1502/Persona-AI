// The purples must stay readable (WCAG: 4.5:1 for normal text). Needs no database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromHex = (hex) => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));

// oklch to linear sRGB
function fromOklch(l, c, h) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ].map((v) => Math.min(1, Math.max(0, v)));
}

const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function contrast(one, two) {
  const [light, dark] = [luminance(one), luminance(two)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const css = read("app/globals.css");
const [lightBlock, darkBlock] = css.split("\n.dark {");
function token(block, name) {
  const value = block.match(new RegExp(`\\n\\s*--${name}: ([^;]+);`))[1];
  const same = value.match(/^var\(--([\w-]+)\)$/);
  if (same) return token(block, same[1]);
  return fromOklch(...value.match(/oklch\(([^)]+)\)/)[1].split(" ").map(Number));
}

test("the theme colours can be read in light and dark mode", () => {
  for (const [theme, block] of [["light", lightBlock], ["dark", darkBlock]]) {
    for (const [text, background] of [
      ["primary", "background"],
      ["primary", "card"],
      ["primary-foreground", "primary-strong"],
    ]) {
      const ratio = contrast(token(block, text), token(block, background));
      assert.ok(ratio >= 4.5, `${theme}: ${text} on ${background} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test("pages with their own colour tables use readable purples", () => {
  const white = fromHex("#ffffff");
  for (const file of ["app/social-mentor/page.jsx", "app/inquizzo/page.jsx", "app/inquizzo/RandomQuiz/page.jsx", "app/inquizzo/QuizDomainSelection/page.jsx"]) {
    const source = read(file);
    const buttons = [...source.matchAll(/btnPrimaryBg: '(#\w{6})'/g)].map((m) => m[1]);
    const texts = [...source.matchAll(/\bprimary: '(#\w{6})'/g)].map((m) => m[1]);
    assert.equal(buttons.length, 2, file);
    for (const colour of buttons) assert.ok(contrast(white, fromHex(colour)) >= 4.5, `${file}: white on ${colour}`);
    // The first table is for the light page, the second for the dark one
    assert.ok(contrast(fromHex(texts[0]), token(lightBlock, "background")) >= 4.5, `${file}: ${texts[0]} on the light page`);
    assert.ok(contrast(fromHex(texts[1]), token(darkBlock, "background")) >= 4.5, `${file}: ${texts[1]} on the dark page`);
  }
});

test("white text never sits on the lighter purple", () => {
  for (const file of ["app/components/confidence-coach/ConfidenceCoachUI.jsx", "app/(auth)/login/signin-form.jsx", "components/ui/button.jsx"]) {
    assert.doesNotMatch(read(file), /bg-primary(?![\w/-])[^"'`\n]*text-(white|primary-foreground)/, file);
  }
});
