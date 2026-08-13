import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { n3Vocabulary } from "./n3-vocabulary.mjs";
import { n3Kanji, validateKanjiCurriculum } from "./n3-kanji.mjs";
import { masteryTargets, validateVocabularyCurriculum } from "./n3-content-policy.mjs";
import { reviewedGrammarCards, validateGrammarCurriculum } from "./n3-grammar.mjs";
import { validatePracticalContent } from "./practical-expressions.mjs";
import { vocabularyReadingLayouts } from "./vocabulary-reading-layouts.mjs";
import { reviewedVocabularyExampleMeanings } from "./reviewed-example-meanings.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const candidate = JSON.parse(fs.readFileSync(path.join(root, "generated", "full-curriculum-candidates.json"), "utf8"));
const errors = [];
const warnings = [];

function check(condition, message) {
  if (!condition) errors.push(message);
}

function stripRuby(value) {
  return String(value).replace(/([一-龯々]+)\[([^\]]+)\]/gu, "$1");
}

function hasRepeatedMeaningSegments(value) {
  const segments = String(value).split(/\s*[,;/]\s*/u).map((part) => part.trim()).filter(Boolean);
  const normalized = segments.map((part) => part.normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase("ko-KR"));
  return new Set(normalized).size !== normalized.length;
}

const expectedDays = Array.from({ length: 100 }, (_, index) => String(index + 1));
check(JSON.stringify(Object.keys(n3Vocabulary)) === JSON.stringify(expectedDays), "vocabulary days must be exactly 1-100");
check(JSON.stringify(Object.keys(n3Kanji)) === JSON.stringify(expectedDays), "kanji days must be exactly 1-100");

const vocabularyValidation = validateVocabularyCurriculum(n3Vocabulary);
const kanjiValidation = validateKanjiCurriculum(n3Kanji);
const grammarValidation = validateGrammarCurriculum(reviewedGrammarCards);
const practicalValidation = validatePracticalContent();
errors.push(...vocabularyValidation.errors, ...kanjiValidation.errors, ...grammarValidation.errors, ...practicalValidation.errors);

for (const [day, rows] of Object.entries(n3Vocabulary)) {
  rows.forEach((row, index) => {
    const [front, reading, meaning, example, , ruby = "", koreanPronunciation = "", exampleMeaning = ""] = row;
    const cardId = `vocab-w${String(day).padStart(2, "0")}-${String(index + 1).padStart(3, "0")}`;
    const effectiveExampleMeaning = exampleMeaning || reviewedVocabularyExampleMeanings[cardId] || "";
    const layout = vocabularyReadingLayouts[`${front}\u0000${reading}`] || {};
    const effectiveRuby = ruby || layout.exampleRuby || example;
    const effectiveKoreanPronunciation = koreanPronunciation || layout.exampleKorean || "";
    const location = `vocabulary day ${day} item ${index + 1} ${front}/${reading}`;
    check(!/(?:다음과\s*같습니다|사전적\s*의미|(?:라는|는)\s*말의\s*(?:뜻|의미)|(?:입니다|이에요|예요)\.?$)/u.test(meaning), `${location}: model prompt residue in Korean meaning`);
    check(!/[A-Za-zぁ-んァ-ヶ一-龯]/u.test(meaning), `${location}: non-Korean script in Korean meaning (${meaning})`);
    check((meaning.match(/\(/gu) ?? []).length === (meaning.match(/\)/gu) ?? []).length, `${location}: unbalanced parentheses in Korean meaning (${meaning})`);
    check(!hasRepeatedMeaningSegments(meaning), `${location}: repeated Korean meaning segment (${meaning})`);
    check(stripRuby(effectiveRuby) === example, `${location}: ruby base does not reconstruct example`);
    check(!/[\[\]]/u.test(stripRuby(effectiveRuby)), `${location}: malformed ruby brackets`);
    check(!/[一-龯々]/u.test(example) || /[一-龯々]+\[[^\]]+\]/u.test(effectiveRuby), `${location}: kanji example is missing ruby markup`);
    check(/[가-힣]/u.test(effectiveKoreanPronunciation), `${location}: missing Korean pronunciation`);
    check(/[가-힣]/u.test(effectiveExampleMeaning), `${location}: missing Korean example translation`);
    if (Number(day) >= 11) {
      const translationSource = candidate.days[day]?.[index]?.example?.translationSource;
      // Controlled fallback translations deliberately quote the target word
      // so the learner can connect the explanation to the Japanese form.
      if (translationSource !== "controlled Korean fallback" && /[ぁ-んァ-ヶ一-龯]/u.test(effectiveExampleMeaning)) {
        warnings.push(`${location}: Japanese script remains in example translation`);
      }
    }
  });
}

for (const [day, rows] of Object.entries(n3Kanji)) {
  rows.forEach((row, index) => {
    const [character, label, onReading, kunReading, coreWord, coreReading, wordMeaning] = row;
    const location = `kanji day ${day} item ${index + 1} ${character}`;
    check(row.length === 7 && row.every(Boolean), `${location}: incomplete row`);
    check(!/[A-Za-zぁ-んァ-ヶ一-龯]/u.test(label), `${location}: non-Korean script in Korean label (${label})`);
    check(onReading === "—" || /^[ぁ-んー・～]+$/u.test(onReading), `${location}: on-reading must be hiragana`);
    check(kunReading === "—" || /^[ぁ-んー・～（）]+$/u.test(kunReading), `${location}: kun-reading must be hiragana`);
    check(Boolean(coreWord && coreReading && wordMeaning), `${location}: missing linked vocabulary`);
  });
}

const normalizedGrammar = new Set();
for (const card of reviewedGrammarCards) {
  const key = card.form.normalize("NFKC").replace(/[～〜\s・]/gu, "").replaceAll("／", "/");
  check(!normalizedGrammar.has(key), `${card.id}: normalized duplicate grammar form ${card.form}`);
  normalizedGrammar.add(key);
  check(/[가-힣]/u.test(card.meaning), `${card.id}: Korean meaning missing`);
  check(Boolean(card.connection), `${card.id}: connection explanation missing`);
  check(stripRuby(card.exampleRuby) === card.example, `${card.id}: example ruby mismatch`);
  check(stripRuby(card.chatRuby) === card.chatExample, `${card.id}: chat ruby mismatch`);
  check(Boolean(card.answer && card.distractors?.length && card.orderPieces?.length && card.textOptions?.length && card.productionAnswer), `${card.id}: incomplete five-mode assessment data`);
}

const generatedVocabulary = Object.values(candidate.days).flat();
const generatedKanji = Object.values(candidate.kanjiDays).flat();
const sourceCounts = Object.fromEntries([
  ...new Set(generatedVocabulary.map((item) => item.meaningSource)),
].map((source) => [source, generatedVocabulary.filter((item) => item.meaningSource === source).length]));
const exampleSourceCounts = Object.fromEntries([
  ...new Set(generatedVocabulary.map((item) => item.example.translationSource)),
].map((source) => [source, generatedVocabulary.filter((item) => item.example.translationSource === source).length]));
const kanjiSourceCounts = Object.fromEntries([
  ...new Set(generatedKanji.map((item) => item.meaningSource)),
].map((source) => [source, generatedKanji.filter((item) => item.meaningSource === source).length]));

check(
  (sourceCounts["Korean Wiktionary English entry"] ?? 0) === 0,
  "English-headword reverse lookup is not an accepted final meaning source because homonyms can select the wrong sense",
);
check(
  !Object.keys(sourceCounts).some((source) => /draft|audit required/i.test(source)),
  "provisional vocabulary meanings remain in the final curriculum",
);
check(
  !Object.keys(exampleSourceCounts).some((source) => /draft|audit required/i.test(source)),
  "provisional example translations remain in the final curriculum",
);
check(
  Object.values(sourceCounts).reduce((sum, count) => sum + count, 0) === 3_600,
  "generated vocabulary provenance must cover all Day 11-100 cards",
);

const report = {
  generatedAt: new Date().toISOString(),
  ok: errors.length === 0,
  targets: masteryTargets,
  totals: {
    days: 100,
    vocabulary: vocabularyValidation.total,
    kanji: kanjiValidation.total,
    grammar: reviewedGrammarCards.length,
    practicalExpressions: practicalValidation.expressions,
    practicalExams: practicalValidation.exams,
    cards: vocabularyValidation.total + kanjiValidation.total + reviewedGrammarCards.length,
  },
  provenance: { vocabularyMeanings: sourceCounts, exampleTranslations: exampleSourceCounts, kanjiMeanings: kanjiSourceCounts },
  warnings: { count: warnings.length, sample: warnings.slice(0, 50) },
  errors,
};

fs.writeFileSync(path.join(root, "generated", "full-content-audit-report.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
console.log(JSON.stringify(report, null, 2));
assert.equal(report.ok, true, errors.join("\n"));
