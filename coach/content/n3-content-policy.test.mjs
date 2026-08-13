import assert from "node:assert/strict";
import test from "node:test";
import { n3Vocabulary } from "./n3-vocabulary.mjs";
import { n3Kanji, validateKanjiCurriculum } from "./n3-kanji.mjs";
import { catalogTiers, masteryTargets, priorityScore, validateVocabularyCurriculum } from "./n3-content-policy.mjs";

test("the long-term catalog targets exactly 4,000 vocabulary and 1,000 kanji", () => {
  assert.equal(catalogTiers.reduce((sum, tier) => sum + tier.vocabulary, 0), masteryTargets.vocabulary);
  assert.equal(catalogTiers.reduce((sum, tier) => sum + tier.kanji, 0), masteryTargets.kanji);
});

test("the reviewed 100-day curriculum has exact daily POS balance", () => {
  const result = validateVocabularyCurriculum(n3Vocabulary);
  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.equal(result.total, 4000);
});

test("the reviewed 100-day kanji curriculum has ten unique complete items per day", () => {
  const result = validateKanjiCurriculum(n3Kanji);
  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.equal(result.total, 1000);
});

test("priority score weights JLPT fit, frequency, and practical value", () => {
  assert.equal(priorityScore({
    jlpt_fit: 1,
    corpus_frequency: 1,
    practical_value: 1,
    kanji_family_leverage: 1,
    learner_relevance: 1,
  }), 100);
});
