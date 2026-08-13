// Kuromoji can split fixed Japanese readings into individually valid but
// contextually wrong tokens (for example 一 + 人 => いち + にん).
// Keep reviewed lexical readings here so every generated example uses the
// actual word reading before the generic tokenizer is allowed to annotate it.
export const lexicalRubyOverrides = Object.freeze([
  Object.freeze({
    surface: "一人",
    reading: "ひとり",
    markup: "一人[ひとり]",
    staleMarkups: Object.freeze(["一[いち]人[にん]", "一[ひと]人[り]"]),
    indivisible: true,
  }),
]);

export const indivisibleRubyKeys = new Set(
  lexicalRubyOverrides
    .filter(({ indivisible }) => indivisible)
    .map(({ surface, reading }) => `${surface}\u0000${reading}`),
);
