import assert from "node:assert/strict";
import test from "node:test";

import { vocabularyConjugation } from "./conjugation-aids.mjs";
import { seedCards } from "./week01-04.mjs";

test("godan ku verbs show the requested ku to kimasu change and related forms", () => {
  assert.deepEqual(vocabularyConjugation("開く", "ひらく", "verb"), {
    forms: "開く → 開きます(정중) · 開かない(부정) · 開いて(연결) · 開いた(과거)",
    rule: "～く → ～きます / ～かない / ～いて / ～いた",
  });
});

test("ichidan, adjective, and suru vocabulary receive accurate core transformations", () => {
  assert.match(vocabularyConjugation("調べる", "しらべる", "verb").forms, /調べます.*調べない.*調べて.*調べた/);
  assert.match(vocabularyConjugation("難しい", "むずかしい", "i-adjective").forms, /難しくない.*難しかった.*難しく/);
  assert.match(vocabularyConjugation("便利", "べんり", "na-adjective").forms, /便利です.*便利ではない.*便利でした.*便利に/);
  assert.match(vocabularyConjugation("確認", "かくにん", "noun-suru").forms, /確認します.*確認しない.*確認して.*確認した/);
});

test("every inflecting reviewed vocabulary card includes forms and an ending rule", () => {
  const inflectingTags = new Set(["verb", "i-adjective", "na-adjective", "noun-suru"]);
  const cards = seedCards().filter((card) => card.deck === "vocabulary" && card.tags.some((tag) => inflectingTags.has(tag)));
  assert(cards.length > 0);
  for (const card of cards) {
    assert.match(card.back, /\n기본 활용: .+\n어미 변화: .+\n예문:/);
  }
});
