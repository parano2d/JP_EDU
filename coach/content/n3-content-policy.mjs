export const masteryTargets = Object.freeze({
  vocabulary: 4000,
  kanji: 1000,
  grammar: 180,
  officialListPublished: false,
  acquisitionDaysPerWeek: 5,
  standardStudyDays: 100,
  defaultNewVocabularyPerDay: 40,
  defaultNewKanjiPerDay: 10,
  fridayNewItems: 40,
});

export const catalogTiers = Object.freeze([
  { id: "foundation", vocabulary: 1200, kanji: 300, purpose: "N5~N4 공백 제거와 일상 고빈도" },
  { id: "n3-core", vocabulary: 1800, kanji: 350, purpose: "N3 언어지식·독해 핵심" },
  { id: "n2-bridge", vocabulary: 600, kanji: 250, purpose: "N2 빈출 중 N3 독해·실사용에 전이되는 항목" },
  { id: "practical", vocabulary: 400, kanji: 100, purpose: "업무·채팅·생활 개인화 필수" },
]);

export const priorityWeights = Object.freeze({
  jlpt_fit: 35,
  corpus_frequency: 25,
  practical_value: 20,
  kanji_family_leverage: 10,
  learner_relevance: 10,
});

export const n3ExamFunctions = Object.freeze([
  "kanji-reading",
  "orthography",
  "context",
  "paraphrase",
  "usage",
]);

export const dailyPosQuota = Object.freeze({
  noun: 16,
  verb: 12,
  adjective: 4,
  adverb: 4,
  "noun-suru": 4,
});

export const teachingBlockPosQuota = Object.freeze({
  noun: 4,
  verb: 3,
  adjective: 1,
  adverb: 1,
  "noun-suru": 1,
});

const validPos = new Set(["noun", "verb", "i-adjective", "na-adjective", "adverb", "noun-suru"]);
const kanaPattern = /^[\p{Script=Hiragana}\p{Script=Katakana}ー・\s]+$/u;

function quotaGroup(pos) {
  return pos === "i-adjective" || pos === "na-adjective" ? "adjective" : pos;
}

export function validateVocabularyCurriculum(vocabularyByWeek) {
  const errors = [];
  const seen = new Set();
  let total = 0;
  for (const [week, rows] of Object.entries(vocabularyByWeek)) {
    if (rows.length !== 40) errors.push(`week ${week}: expected 40 vocabulary items, got ${rows.length}`);
    total += rows.length;
    rows.forEach((row, index) => {
      const [front, reading, meaning, example, pos] = row;
      const location = `week ${week} item ${index + 1}`;
      if (!front || !reading || !meaning || !example || !pos) errors.push(`${location}: missing required content`);
      if (!kanaPattern.test(reading || "")) errors.push(`${location}: reading must be kana (${reading || "empty"})`);
      if (!validPos.has(pos)) errors.push(`${location}: invalid part of speech ${pos}`);
      const key = `${front}\u0000${reading}`;
      if (seen.has(key)) errors.push(`${location}: duplicate lemma and reading ${front}/${reading}`);
      seen.add(key);
    });
    for (let start = 0; start < rows.length; start += 10) {
      const actual = {};
      for (const row of rows.slice(start, start + 10)) {
        const group = quotaGroup(row[4]);
        actual[group] = (actual[group] || 0) + 1;
      }
      for (const [group, expected] of Object.entries(teachingBlockPosQuota)) {
        if ((actual[group] || 0) !== expected) {
          errors.push(`week ${week} day ${start / 10 + 1}: ${group} expected ${expected}, got ${actual[group] || 0}`);
        }
      }
    }
    const dailyActual = {};
    for (const row of rows) {
      const group = quotaGroup(row[4]);
      dailyActual[group] = (dailyActual[group] || 0) + 1;
    }
    for (const [group, expected] of Object.entries(dailyPosQuota)) {
      if ((dailyActual[group] || 0) !== expected) {
        errors.push(`day ${week}: ${group} expected ${expected}, got ${dailyActual[group] || 0}`);
      }
    }
  }
  return {
    ok: errors.length === 0,
    total,
    target: masteryTargets.vocabulary,
    approved_buffer_percent: Number(((total / masteryTargets.vocabulary) * 100).toFixed(1)),
    errors,
  };
}

export function priorityScore(signals) {
  let score = 0;
  for (const [key, weight] of Object.entries(priorityWeights)) {
    const value = Number(signals[key]);
    if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error(`${key} must be between 0 and 1`);
    score += value * weight;
  }
  return Number(score.toFixed(2));
}
