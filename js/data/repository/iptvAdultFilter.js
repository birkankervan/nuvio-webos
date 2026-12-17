// Pure adult-content detector for IPTV category / item names (provider-agnostic).
// ponytail: keyword heuristic; providers can still mislabel. Add a PIN/allowlist if needed.
const W = "(?<![\\p{L}\\p{N}])"; // unicode word start (\b fails for Cyrillic/Arabic)
const E = "(?![\\p{L}\\p{N}])";
const CATEGORY_WORDS = [
  "x{3,}",
  "adults?(?!\\s+(?:swim|animation))",
  "porn[oa]?",
  "erotic[ao]?",
  "erotik",
  "erotica",
  "sexy?",
  "\\+\\s?18",
  "18\\s?\\+",
  "\\(18\\)",
  "18\\s?plus",
  "yetiskin(?:ler)?",
  "erwachsene[n]?",
  "adult[ie]",
  "adultos",
  "adultes?",
  "для\\s+взрослых",
  "взрослые",
  "للكبار",
  "للبالغين",
  "بالغين"
];
// Chromium < 64 (webOS 3/4, Tizen 4/5) lacks lookbehind and \p{…}: a literal is a
// parse error for the whole bundle and esbuild cannot lower it, so build these at
// runtime with a fallback (same approach as core/streams/pluginBingeGroup.js).
// ponytail: fallbacks use ASCII/common-script classes, so Cyrillic/Arabic edges blur.
export const unicodeRegExp = (source, flags, fallback) => {
  try {
    return new RegExp(source, flags);
  } catch (_) {
    return fallback;
  }
};
export const LETTER_OR_DIGIT_RE = unicodeRegExp(
  "[\\p{L}\\p{N}]",
  "u",
  /[0-9A-Za-z\u00C0-\u024F\u0370-\u04FF\u0590-\u06FF\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/
);
const CATEGORY_SOURCE = `(?:${CATEGORY_WORDS.join("|")})`;
const CATEGORY_RE = unicodeRegExp(
  `${W}${CATEGORY_SOURCE}${E}`,
  "u",
  new RegExp(`(?:^|[^A-Za-z0-9])${CATEGORY_SOURCE}(?![A-Za-z0-9])`)
);
// Items: a leading provider tag ("XXX:", "XXXX:", "|XXX|", "[XXX]", "18+:") or whole-word porn.
// Tag is case-sensitive so the film "xXx: Return of Xander Cage" is kept.
const ITEM_TAG_RE = unicodeRegExp(
  `^[\\s|[(]*(?:X{3,}|18\\+|\\+18)${E}`,
  "u",
  /^[\s|[(]*(?:X{3,}|18\+|\+18)(?![A-Za-z0-9])/
);
const ITEM_PORN_RE = unicodeRegExp(`${W}porn${E}`, "iu", /(?:^|[^A-Za-z0-9])porn(?![A-Za-z0-9])/i);

const fold = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .toLowerCase();

export const isAdultCategoryName = (name) => CATEGORY_RE.test(fold(name));
export const isAdultItemName = (name) => {
  const text = String(name ?? "");
  return ITEM_TAG_RE.test(text) || ITEM_PORN_RE.test(text);
};
