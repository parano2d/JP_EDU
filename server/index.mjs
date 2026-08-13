import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createVerifiedBackup,
  ensureDailyBackup,
  listBackups,
  restoreVerifiedBackup,
  verifyBackupFile,
} from "../coach/data/backup-service.mjs";
import {
  archiveProfile,
  bumpRevision,
  courseProgress,
  createProfile,
  getActiveProfileId,
  getCard,
  getMemoryState,
  getMetadata,
  getProfile,
  getFoundationWeakItemIds,
  listPracticalExamAttempts,
  listPracticalExpressionProgress,
  listCards,
  listFoundationAttempts,
  listProfiles,
  markPracticalExpressionLearned,
  openDatabase,
  saveFoundationAttempt,
  savePracticalExamAttempt,
  setMetadata,
  switchProfile,
  timestampKst,
  updateProfile,
} from "../coach/data/store.mjs";
import { dueDateKst, memoryRetrievability } from "../coach/srs/fsrs-engine.mjs";
import { gradeAssessment, publicAssessment, textAssessments } from "../coach/content/n3-text-assessments.mjs";
import {
  gradeFoundationResponses,
  publicFoundationCatalog,
  publicFoundationQuestions,
} from "../coach/content/foundation-memory.mjs";
import {
  gradePracticalExam,
  practicalCategoryLabels,
  practicalDifficultyLabels,
  practicalExams,
  practicalExpressions,
  publicPracticalCatalog,
  publicPracticalExam,
} from "../coach/content/practical-expressions.mjs";
import { kanjiComponentReferences } from "../coach/content/kanji-component-references.mjs";
import { vocabularyRelationCatalog } from "../coach/content/vocabulary-relations.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const coachRoot = path.join(projectRoot, "coach");
const runtimeRoot = path.resolve(process.env.NIHONGO_COACH_RUNTIME_ROOT || coachRoot);
const dbPath = path.resolve(process.env.NIHONGO_COACH_DB_PATH || path.join(coachRoot, "data", "nihongo-coach.db"));
const profilePath = path.resolve(process.env.NIHONGO_COACH_PROFILE_PATH || path.join(coachRoot, "data", "profile.json"));
const schedulerPath = path.join(coachRoot, "srs", "scheduler.mjs");
const port = Number(process.env.NIHONGO_COACH_API_PORT || 4174);
const host = process.env.NIHONGO_COACH_API_HOST || "127.0.0.1";

function todayKst() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}

function migrateLegacyProfile() {
  const db = openDatabase({ dbPath });
  try {
    if (getMetadata(db, "legacy_profile_migrated") === "1") return;
    try {
      const legacy = JSON.parse(fs.readFileSync(profilePath, "utf8"));
      updateProfile(db, getActiveProfileId(db), legacy);
    } catch { /* profile.json이 없거나 손상되어도 DB 기본 프로필을 유지합니다. */ }
    setMetadata(db, "legacy_profile_migrated", "1");
  } finally {
    db.close();
  }
}

function runScheduler(args) {
  const output = execFileSync(process.execPath, [schedulerPath, ...args], {
    cwd: coachRoot,
    encoding: "utf8",
    env: { ...process.env, NIHONGO_COACH_DB_PATH: dbPath, NIHONGO_COACH_PROJECT_ROOT: runtimeRoot, NODE_NO_WARNINGS: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(output);
}

function databaseSummary() {
  const db = openDatabase({ dbPath });
  try {
    const profileId = getActiveProfileId(db);
    const cards = listCards(db);
    const counts = {};
    const states = {};
    for (const card of cards.filter((item) => !item.suspended)) {
      counts[card.deck] = (counts[card.deck] || 0) + 1;
      states[card.state] = (states[card.state] || 0) + 1;
    }
    const metadata = Object.fromEntries(db.prepare("SELECT key,value FROM metadata").all().map((row) => [row.key, row.value]));
    const checkpoint = db.prepare("SELECT * FROM checkpoints WHERE profile_id=? ORDER BY id DESC LIMIT 1").get(profileId) || null;
    const grammarLearned = cards.filter((card) => card.deck === "grammar" && !card.suspended && card.state !== "new").length;
    const grammarReviews = db.prepare(`
      SELECT r.rating,r.payload_json FROM reviews r
      JOIN cards c ON c.id=r.card_id
      WHERE r.profile_id=? AND c.deck='grammar' AND r.event='review'
    `).all(profileId);
    const skillStats = {};
    for (const row of grammarReviews) {
      let skill = "grammar-form-input";
      try { skill = JSON.parse(row.payload_json || "{}").skill || skill; } catch { /* old review */ }
      const stat = skillStats[skill] || { attempts: 0, correct: 0 };
      stat.attempts++;
      if (["hard", "good", "easy"].includes(row.rating)) stat.correct++;
      skillStats[skill] = stat;
    }
    const unresolvedErrors = Object.fromEntries(db.prepare(`
      SELECT e.error_type,COUNT(*) AS count FROM errors e
      JOIN cards c ON c.id=e.card_id
      WHERE e.profile_id=? AND c.deck='grammar' AND e.resolved_at IS NULL
      GROUP BY e.error_type
    `).all(profileId).map((row) => [row.error_type, Number(row.count)]));
    const grammar = {
      target: Number(metadata.mastery_target_grammar || 180),
      loaded: counts.grammar || 0,
      learned: grammarLearned,
      skillStats,
      unresolvedErrors,
    };
    const wordUsage = {
      profiles: Number(db.prepare("SELECT COUNT(*) AS count FROM word_usage_profiles").get().count || 0),
      needsReview: Number(db.prepare("SELECT COUNT(*) AS count FROM word_usage_profiles WHERE review_status='needs-review'").get().count || 0),
      byPos: Object.fromEntries(db.prepare("SELECT pos_code,COUNT(*) AS count FROM word_usage_profiles GROUP BY pos_code ORDER BY pos_code").all().map((row) => [row.pos_code, Number(row.count)])),
      facets: Object.fromEntries(db.prepare("SELECT status,COUNT(*) AS count FROM vocabulary_test_facets WHERE profile_id=? GROUP BY status ORDER BY status").all(profileId).map((row) => [row.status, Number(row.count)])),
    };
    const progress = courseProgress(db);
    const reviewSummary = db.prepare(`
      SELECT COUNT(*) AS attempts,
        SUM(CASE WHEN rating IN ('hard','good','easy') THEN 1 ELSE 0 END) AS correct
      FROM reviews WHERE profile_id=? AND event='review'
    `).get(profileId);
    const attempts = Number(reviewSummary.attempts || 0);
    const correct = Number(reviewSummary.correct || 0);
    const progressReport = {
      completed: progress.completed_sessions,
      total: progress.total_sessions,
      nextDay: progress.next_session,
      readyThrough: progress.ready_through,
      currentDay: progress.current_day_status,
      days: progress.day_statuses.filter((status) => status.ready || Object.values(status.started).some(Boolean)),
      attempts,
      correct,
      accuracy: attempts ? Math.round((correct / attempts) * 100) : null,
    };
    const errorRows = db.prepare(`
      SELECT e.id,e.card_id,e.error_type,e.identified_at,e.resolved_at,e.note,
             c.deck,c.front,s.state,s.due
      FROM errors e JOIN cards c ON c.id=e.card_id
      JOIN profile_card_states s ON s.profile_id=e.profile_id AND s.card_id=e.card_id
      WHERE e.profile_id=?
      ORDER BY e.id DESC
    `).all(profileId);
    const unresolved = errorRows.filter((row) => !row.resolved_at);
    const byType = Object.fromEntries([...new Set(unresolved.map((row) => row.error_type))].map((type) => [type, unresolved.filter((row) => row.error_type === type).length]));
    const byDeck = Object.fromEntries([...new Set(unresolved.map((row) => row.deck))].map((deck) => [deck, unresolved.filter((row) => row.deck === deck).length]));
    const errorReport = {
      total: errorRows.length,
      unresolved: unresolved.length,
      resolved: errorRows.length - unresolved.length,
      byType,
      byDeck,
      items: unresolved.slice(0, 50),
    };
    const activeCards = cards.filter((card) => !card.suspended);
    const mastery = {
      unseen: activeCards.filter((card) => card.state === "new").length,
      learning: activeCards.filter((card) => ["learning", "relearning"].includes(card.state)).length,
      settling: activeCards.filter((card) => card.state === "review" && Number(card.interval || 0) < 7).length,
      established: activeCards.filter((card) => card.state === "review" && Number(card.interval || 0) >= 7 && Number(card.interval || 0) < 30).length,
      mastered: activeCards.filter((card) => card.state === "review" && Number(card.interval || 0) >= 30).length,
      byDeck: Object.fromEntries(["vocabulary", "kanji", "grammar"].map((deck) => {
        const deckCards = activeCards.filter((card) => card.deck === deck);
        return [deck, {
          total: deckCards.length,
          tested: deckCards.filter((card) => card.first_test_at).length,
          established: deckCards.filter((card) => card.state === "review" && Number(card.interval || 0) >= 7).length,
          mastered: deckCards.filter((card) => card.state === "review" && Number(card.interval || 0) >= 30).length,
        }];
      })),
    };
    const contentReviewed = activeCards.filter((card) => card.tags?.includes("content-reviewed")).length;
    const contentTrust = {
      total: activeCards.length,
      reviewed: contentReviewed,
      reviewCoverage: activeCards.length ? Math.round((contentReviewed / activeCards.length) * 1000) / 10 : 0,
      usageNeedsReview: wordUsage.needsReview,
      lastAudit: metadata.content_quality_validated_at || metadata.updated_at || null,
      auditStatus: ["1", "true", "ok"].includes(String(metadata.content_quality_validated || "").toLowerCase()) ? "검수 통과" : "점검 필요",
    };
    return {
      counts,
      states,
      metadata,
      checkpoint,
      grammar,
      wordUsage,
      profiles: { activeId: profileId, items: listProfiles(db) },
      reports: { progress: progressReport, errors: errorReport, mastery, contentTrust },
    };
  } finally { db.close(); }
}

function parseBackFields(back = "") {
  const fields = {};
  for (const line of String(back).split("\n")) {
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const label = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (label && value) fields[label] = value;
  }
  return fields;
}

export function vocabularyRelations(card, candidateCards = []) {
  if (!card || card.deck !== "vocabulary") return [];
  const vocabularyByFront = new Map(
    [card, ...candidateCards]
      .filter((candidate) => candidate?.deck === "vocabulary")
      .map((candidate) => [candidate.front, candidate]),
  );

  return vocabularyRelationCatalog
    .filter((relation) => relation.left === card.front || relation.right === card.front)
    .map((relation) => {
      const relatedWord = relation.left === card.front ? relation.right : relation.left;
      const relatedCard = vocabularyByFront.get(relatedWord);
      if (!relatedCard) return null;
      const fields = parseBackFields(relatedCard.back);
      return {
        type: relation.type,
        word: relatedCard.front,
        reading: fields["히라가나 읽기"] || "",
        pronunciation: fields["한국어식 발음"] || "",
        ruby: fields["단어 요미가나"] || relatedCard.front,
        meaning: fields["뜻"] || "",
        note: relation.note || "",
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === "similar" ? -1 : 1;
      return a.word.localeCompare(b.word, "ja");
    });
}

function splitMeaningAnswers(value = "") {
  return [...new Set(String(value)
    .replaceAll("／", "/")
    .split(/\s*(?:\/|,|、| 또는 )\s*/u)
    .map((item) => item.trim())
    .filter(Boolean))];
}

function splitFieldList(value = "") {
  return [...new Set(String(value).split("｜").map((item) => item.trim()).filter(Boolean))];
}

function meaningAcceptedAnswers(fields) {
  return [...new Set([
    ...splitMeaningAnswers(fields["뜻"] || ""),
    ...splitFieldList(fields["허용 뜻"] || ""),
  ].filter(Boolean))];
}

function escapeRegExp(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function koreanHintTerms(answer = "") {
  const compact = String(answer).trim();
  const terms = [compact];
  if (compact.endsWith("하다") || compact.endsWith("되다") || compact.endsWith("이다")) {
    terms.push(compact.slice(0, -2));
  } else if (compact.endsWith("다")) {
    terms.push(compact.slice(0, -1));
  }
  return [...new Set(terms.filter((term) => [...term.replace(/\s/gu, "")].length >= 2))]
    .sort((left, right) => right.length - left.length);
}

function maskedMeaningContext(exampleMeaning = "", answers = []) {
  let context = String(exampleMeaning).trim();
  if (!context) return "";
  let masked = false;
  const terms = [...new Set(answers.flatMap(koreanHintTerms))]
    .sort((left, right) => right.length - left.length);
  for (const term of terms) {
    const next = context.replace(new RegExp(escapeRegExp(term), "gu"), "（뜻）");
    if (next !== context) masked = true;
    context = next;
  }
  return masked ? context.replace(/(?:（뜻）){2,}/gu, "（뜻）") : "";
}

function japaneseMoraCount(reading = "") {
  return [...String(reading).replace(/[\s・]/gu, "")]
    .filter((character) => !/[ゃゅょぁぃぅぇぉャュョァィゥェォ]/u.test(character))
    .length;
}

function vocabularyMeaningHint(fields, meaningAnswers, partOfSpeech) {
  const primary = meaningAnswers[0] || fields["뜻"] || "";
  const compact = primary.replace(/[\s、，,.!?！？]/gu, "");
  const context = maskedMeaningContext(fields["예문 뜻"], meaningAnswers);
  const compactPartOfSpeech = String(partOfSpeech).replace(/\s/gu, "");
  const partOfSpeechLeaksAnswer = meaningAnswers.some((answer) => {
    const compactAnswer = String(answer).replace(/\s/gu, "");
    return [...compactAnswer].length >= 2 && compactPartOfSpeech.includes(compactAnswer);
  });
  const clues = [partOfSpeechLeaksAnswer ? "① 범주: 문법 용어" : `① 품사: ${partOfSpeech}`];
  if (context) clues.push(`② 예문 맥락: ${context}`);
  if ([...compact].length > 1) {
    clues.push(`${context ? "③" : "②"} 뜻의 첫 음절: ${[...compact][0]} · ${[...compact].length}음절`);
  } else if (compact) {
    clues.push(`${context ? "③" : "②"} 뜻 길이: 1음절`);
  }
  return clues.join("\n");
}

function vocabularyReadingHint(reading, partOfSpeech) {
  const first = [...String(reading)][0] || "?";
  const moraCount = japaneseMoraCount(reading);
  return [
    `① 품사: ${partOfSpeech}`,
    moraCount ? `② 읽기 길이: ${moraCount}박(모라)` : "",
    `③ 시작 소리: ${first}`,
  ].filter(Boolean).join("\n");
}

function vocabularyFormHint(front, partOfSpeech, hasKatakana) {
  const first = [...String(front)][0] || "?";
  const characterCount = [...String(front).replace(/\s/gu, "")].length;
  return [
    `① 품사: ${partOfSpeech}`,
    `② 표기 종류: ${hasKatakana ? "가타카나" : "일본어 표기"}`,
    `③ 시작 글자: ${first}${characterCount ? ` · ${characterCount}자` : ""}`,
  ].join("\n");
}

function correctionAcceptedAnswers(fields, fallback = "") {
  const answers = [
    ...splitFieldList(fields["정답"] || ""),
    ...splitFieldList(fields["정답 예"] || ""),
    ...splitFieldList(fields["자연스러운 표현"] || ""),
    ...splitFieldList(fields["허용 정답"] || ""),
    ...splitFieldList(fields["다른 표현"] || ""),
  ];
  return [...new Set((answers.length ? answers : [String(fallback).trim()]).filter(Boolean))];
}

function grammarAcceptedAnswers(fields) {
  const canonical = fields["정답"] || fields["정답 예"] || "";
  return [...new Set([canonical, ...splitFieldList(fields["허용 정답"] || "")].filter(Boolean))];
}

function stableHash(value) {
  let hash = 2166136261;
  for (const character of String(value)) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function makeChoice(correct, candidates, seed) {
  const distractors = [...new Set(candidates.map((item) => String(item || "").trim()).filter((item) => item && item !== correct))]
    .sort((left, right) => stableHash(`${seed}|${left}`) - stableHash(`${seed}|${right}`))
    .slice(0, 3);
  const values = [correct, ...distractors]
    .sort((left, right) => stableHash(`${seed}|option|${left}`) - stableHash(`${seed}|option|${right}`));
  const options = values.map((text, index) => ({ id: `option-${index + 1}`, text }));
  return { options, correctOptionId: options.find((option) => option.text === correct)?.id || "option-1" };
}

function makeOrderOptions(pieces, seed) {
  return pieces
    .map((text, index) => ({ id: `piece-${index + 1}`, text }))
    .sort((left, right) => stableHash(`${seed}|piece|${left.id}`) - stableHash(`${seed}|piece|${right.id}`));
}

function coreWordParts(value = "") {
  const match = String(value).match(/^(.+?)[（(]([^）)]+)[）)]$/u);
  return match ? { word: match[1].trim(), reading: match[2].trim() } : { word: String(value).trim(), reading: "" };
}

function kanjiRubySegments(value = "") {
  const segments = [];
  const pattern = /([一-龯々]+)\[([^\]]+)\]/gu;
  let match;
  while ((match = pattern.exec(String(value))) !== null) {
    segments.push({ character: match[1], readingInWord: match[2].trim() });
  }
  return segments;
}

function kanjiReadingCandidates(card) {
  if (!card) return [];
  const fields = parseBackFields(card.back);
  return [...new Set([fields["음독"], fields["훈독"]]
    .filter(Boolean)
    .flatMap((value) => value.split(/[・／/,]/u))
    .map((value) => value.replace(/（[^）]*）|\([^)]*\)/gu, "").replace(/[.·-]/gu, "").trim())
    .filter((value) => value && value !== "—"))]
    .sort((left, right) => [...right].length - [...left].length);
}

function splitKnownKanjiReading(characters, reading, kanjiCards) {
  const solve = (index, cursor) => {
    if (index === characters.length) return cursor === reading.length ? [] : null;
    const candidates = kanjiReadingCandidates(kanjiCards.get(characters[index]));
    for (const candidate of candidates) {
      if (!reading.startsWith(candidate, cursor)) continue;
      const remainder = solve(index + 1, cursor + candidate.length);
      if (remainder) return [candidate, ...remainder];
    }
    return null;
  };
  return solve(0, 0);
}

export function kanjiComposition(card, candidateCards = []) {
  if (!card || card.deck !== "kanji") return null;
  const fields = parseBackFields(card.back);
  const coreWord = coreWordParts(fields["핵심 단어"] || card.front);
  const kanjiCards = new Map([card, ...candidateCards]
    .filter((candidate) => candidate.deck === "kanji")
    .map((candidate) => [candidate.front, candidate]));
  const rubySegments = kanjiRubySegments(fields["단어 요미가나"] || "");
  const readingGroups = rubySegments
    .filter((segment) => [...segment.character].filter((character) => /[一-龯々]/u.test(character)).length > 1)
    .map((segment) => ({ word: segment.character, reading: segment.readingInWord }));
  const fallbackCharacters = [...coreWord.word].filter((character) => /[一-龯々]/u.test(character));
  const fallbackReadings = splitKnownKanjiReading(fallbackCharacters, coreWord.reading, kanjiCards);
  const segments = rubySegments.length
    ? rubySegments.flatMap((segment) => {
        const segmentCharacters = [...segment.character].filter((character) => /[一-龯々]/u.test(character));
        if (segmentCharacters.length <= 1) return [{ ...segment, readingGroup: "" }];
        return segmentCharacters.map((character) => ({ character, readingInWord: "", readingGroup: segment.character }));
      })
    : fallbackCharacters.map((character, index) => ({ character, readingInWord: fallbackReadings?.[index] || "", readingGroup: "" }));
  const characters = segments.map((segment, index) => {
    const previousCharacter = index > 0 ? segments[index - 1].character : "";
    const iterationMark = segment.character === "々";
    const source = iterationMark ? kanjiCards.get(previousCharacter) : kanjiCards.get(segment.character);
    const characterFields = source ? parseBackFields(source.back) : {};
    const reference = kanjiComponentReferences[segment.character] || null;
    return {
      character: segment.character,
      readingInWord: segment.readingInWord,
      readingGroup: segment.readingGroup,
      meaning: iterationMark ? `앞 한자 ${previousCharacter} 반복` : characterFields["뜻"] || reference?.meaning || "미등록",
      onyomi: iterationMark ? "—" : characterFields["음독"] || reference?.onyomi || "—",
      kunyomi: iterationMark ? "—" : characterFields["훈독"] || reference?.kunyomi || "—",
      isTarget: segment.character === card.front,
      available: Boolean(source) || Boolean(reference) || iterationMark,
    };
  });
  return {
    word: coreWord.word,
    reading: coreWord.reading,
    pronunciation: fields["한국어식 발음"] || "",
    meaning: fields["단어 뜻"] || "",
    readingGroups,
    characters,
  };
}

function writingKind(value = "") {
  if (/[一-龯々]/u.test(value)) return "kanji";
  if (/[ァ-ヶー]/u.test(value)) return "katakana";
  return "kana";
}

function sharedCharacterCount(left = "", right = "") {
  const rightCharacters = new Set([...String(right)]);
  return [...new Set([...String(left)])].filter((character) => rightCharacters.has(character)).length;
}

function makePracticeChoice(correct, candidates, seed) {
  const correctLength = [...String(correct)].length;
  const distractors = [...new Set(candidates
    .map((item) => String(item || "").trim())
    .filter((item) => item && item !== correct))]
    .sort((left, right) => {
      const leftScore = Math.abs([...left].length - correctLength) * 2 - sharedCharacterCount(correct, left) * 8;
      const rightScore = Math.abs([...right].length - correctLength) * 2 - sharedCharacterCount(correct, right) * 8;
      return leftScore - rightScore || stableHash(seed + "|" + left) - stableHash(seed + "|" + right);
    })
    .slice(0, 7);
  const optionPool = [correct, ...distractors].map((text) => ({
    id: "practice-" + stableHash(seed + "|pool|" + text).toString(36),
    text,
  }));
  const values = [correct, ...distractors.slice(0, 3)]
    .sort((left, right) => stableHash(seed + "|option|" + left) - stableHash(seed + "|option|" + right));
  const options = values.map((text) => optionPool.find((option) => option.text === text));
  return {
    options,
    optionPool,
    correctOptionId: options.find((option) => option.text === correct)?.id || "practice-1",
  };
}

const grammarPracticeGoalOverrides = Object.freeze({
  "grammar-w01-001": "명사를 현재 시제의 정중한 긍정으로 서술한다.",
  "grammar-w02-001": "만나는 상대를 나타내는 조사를 선택한다.",
  "grammar-w02-002": "이미 정한 화제를 나타내는 조사를 선택한다.",
  "grammar-w02-003": "첫 빈칸은 목적지, 둘째 빈칸은 이동 수단을 나타내는 조사로 완성한다.",
  "grammar-w03-002": "생각이나 판단의 내용을 인용하는 조사를 선택한다.",
  "grammar-w03-003": "직접·간접 발화의 내용을 인용하는 조사를 선택한다.",
  "grammar-w03-004": "개인 의지가 아니라 외부 일정표·계획으로 정해진 예정을 표현한다.",
  "grammar-foundation-018": "행동이 일어나는 장소를 나타내는 조사를 선택한다.",
  "grammar-foundation-021": "な형용사 또는 명사를 뒤말과 나란히 연결한다.",
  "grammar-n3-044": "상태가 바뀌기 전이나 가능한 동안에 해 둘 행동을 나타낸다.",
  "grammar-n3-045": "정해진 기간 안에 한 번 일어난 사건을 나타낸다.",
  "grammar-n3-048": "한쪽의 점진적인 변화와 함께 다른 쪽도 변함을 나타낸다.",
  "grammar-n3-049": "기준·방침을 따르거나 한쪽 변화에 맞춰 변함을 나타낸다.",
  "grammar-n3-059": "일상적인 말투로 기대와 다른 결과에 대한 의외·불만을 나타낸다.",
  "grammar-n3-060": "격식 있는 말투로 예상과 반대되는 결과를 객관적으로 나타낸다.",
  "grammar-n3-066": "한 대상의 서로 다른 두 측면이나 두 상황을 중립적으로 병렬한다.",
  "grammar-n3-067": "같은 대상이 가진 장점과 단점처럼 서로 반대되는 면을 나타낸다.",
  "grammar-n3-069": "‘뿐만 아니라’를 다소 문어적이고 강조된 말투로 나타낸다.",
  "grammar-n3-070": "‘뿐만 아니라’를 회화·일반문에서 중립적으로 나타낸다.",
  "grammar-n3-071": "의지로 통제할 수 있는 행동의 직접적인 목적을 나타낸다.",
  "grammar-n3-072": "능력·상태의 달성이나 부정적인 일을 피하려는 목적을 나타낸다.",
  "grammar-n3-086": "눈앞의 모습이나 징후를 직접 보고 한 추측을 나타낸다.",
  "grammar-n3-087": "다른 사람이나 매체에서 전해 들은 내용을 인용한다.",
  "grammar-n3-088": "근거를 바탕으로 한 비교적 격식 있는 추측·비유를 나타낸다.",
  "grammar-n3-089": "회화에서 쓰는 비교적 가벼운 추측·비유를 나타낸다.",
  "grammar-n3-090": "간접 정보에 근거한 추측 또는 그 대상다운 전형성을 나타낸다.",
  "grammar-n3-101": "수량의 어림이 아니라 상태가 극단적으로 이른 정도를 나타낸다.",
  "grammar-n3-102": "시간·수량을 대략적으로 어림해 말한다.",
  "grammar-n3-108": "부정 서술어와 호응하여 다른 것은 없다는 강한 한정을 나타낸다.",
  "grammar-n3-109": "긍정·부정 어느 쪽에도 쓸 수 있는 중립적인 한정을 나타낸다.",
  "grammar-n3-110": "같은 행동·대상에 치우친 반복이나 과다함을 나타낸다.",
  "grammar-n3-116": "회화와 일반문에서 조사·질문·설명의 주제를 중립적으로 제시한다.",
  "grammar-n3-117": "공지·보고서 등에서 주제를 비교적 격식 있게 제시한다.",
  "grammar-n3-118": "뒤에 오는 명사를 꾸며 ‘~에 대한’ 관계를 만든다.",
  "grammar-n3-137": "어떤 행동을 하지 않은 채 다른 행동을 했음을 문어적·간결하게 나타낸다.",
  "grammar-n3-138": "회화나 부탁 문장에서 어떤 행동을 하지 않음·하지 말 것을 나타낸다.",
  "grammar-n3-178": "바람직하지 않은 결과가 생길 위험을 격식 있게 경고한다.",
  "grammar-n3-179": "좋고 나쁨을 정하지 않고 어떤 일이 생길 가능성을 중립적으로 나타낸다.",
});

function grammarPracticeGoal(card, fields) {
  return grammarPracticeGoalOverrides[card.id]
    || fields["기능"]
    || fields["뜻"]
    || "교습에서 제시한 기능과 접속 조건에 맞게 완성한다.";
}

export function learningPractice(card, candidateCards = []) {
  const fields = parseBackFields(card.back);
  const currentDayTag = (() => {
    try {
      return JSON.parse(card.tags_json || "[]").find((tag) => /^day\d{3}$/u.test(tag)) || "";
    } catch {
      return "";
    }
  })();
  const candidates = candidateCards
    .filter((candidate) => candidate.deck === card.deck && candidate.id !== card.id)
    .map((candidate) => {
      let tags = [];
      try { tags = JSON.parse(candidate.tags_json || "[]"); } catch { tags = []; }
      return { card: candidate, fields: parseBackFields(candidate.back), tags };
    });
  const step = (id, label, prompt, guide, answer, values, explanation, metadata = {}) => {
    const choice = makePracticeChoice(answer, values, card.id + ":" + id);
    return { id, label, prompt, guide, explanation, ...metadata, ...choice };
  };

  if (card.deck === "vocabulary") {
    const reading = fields["히라가나 읽기"] || "";
    const meaning = fields["뜻"] || "";
    const partOfSpeech = fields["품사"] || "";
    const samePartOfSpeech = candidates.filter((candidate) => candidate.fields["품사"] === partOfSpeech);
    const sameDayAndPart = samePartOfSpeech.filter((candidate) => currentDayTag && candidate.tags.includes(currentDayTag));
    const pool = sameDayAndPart.length >= 3 ? sameDayAndPart : samePartOfSpeech.length >= 3 ? samePartOfSpeech : candidates;
    const sameWriting = samePartOfSpeech.filter((candidate) => writingKind(candidate.card.front) === writingKind(card.front));
    const writingPool = sameWriting.length >= 3 ? sameWriting : pool;
    return {
      steps: [
        step("reading", "1 · 표기에서 읽기 선택", card.front, "정확한 히라가나 읽기를 하나 고르세요.", reading, pool.map((candidate) => candidate.fields["히라가나 읽기"]), card.front + "의 읽기는 " + reading + "입니다."),
        step("meaning", "2 · 표기에서 뜻 선택", card.front, "핵심 한국어 뜻을 하나 고르세요.", meaning, pool.map((candidate) => candidate.fields["뜻"]), card.front + "의 핵심 뜻은 ‘" + meaning + "’입니다."),
        step("form", "3 · 뜻에서 표기 선택", meaning, "뜻에 맞는 정확한 일본어 표기를 하나 고르세요.", card.front, writingPool.map((candidate) => candidate.card.front), "‘" + meaning + "’에 해당하는 표기는 " + card.front + "입니다."),
      ],
    };
  }

  if (card.deck === "kanji") {
    const core = coreWordParts(fields["핵심 단어"] || "");
    const meaning = fields["단어 뜻"] || fields["뜻"] || "";
    return {
      steps: [
        step("meaning", "1 · 한자 뜻 선택", card.front, "이 한자의 핵심 한국어 뜻을 하나 고르세요.", fields["뜻"] || meaning, candidates.map((candidate) => candidate.fields["뜻"]), card.front + "의 핵심 뜻은 ‘" + (fields["뜻"] || meaning) + "’입니다."),
        step("reading", "2 · 핵심 단어 읽기 선택", core.word || card.front, "핵심 단어의 히라가나 읽기를 하나 고르세요.", core.reading || fields["음독"] || fields["훈독"] || "", candidates.map((candidate) => coreWordParts(candidate.fields["핵심 단어"] || "").reading), (core.word || card.front) + "의 읽기는 " + (core.reading || fields["음독"] || fields["훈독"] || "") + "입니다."),
        step("form", "3 · 뜻에서 단어 선택", meaning, "뜻에 맞는 한자 포함 핵심 단어를 하나 고르세요.", core.word || card.front, candidates.map((candidate) => coreWordParts(candidate.fields["핵심 단어"] || "").word), "‘" + meaning + "’에 해당하는 핵심 단어는 " + (core.word || card.front) + "입니다."),
      ],
    };
  }

  const grammarAnswer = fields["정답"] || fields["정답 예"] || "";
  const curatedDistractors = splitFieldList(fields["오답 선지"] || "");
  const contextPrompt = fields["텍스트 문제"] || card.front;
  const contextAnswer = fields["텍스트 정답"] || grammarAnswer;
  const contextOptions = splitFieldList(fields["텍스트 선지"] || "");
  const productionCue = fields["산출 지시"] || fields["뜻"] || card.front;
  const productionAnswer = fields["산출 정답"] || fields["배열 정답"] || grammarAnswer;
  const sameDayCandidates = candidates.filter((candidate) => currentDayTag && candidate.tags.includes(currentDayTag));
  const productionPool = sameDayCandidates.length >= 3 ? sameDayCandidates : candidates;
  const grammarGoal = grammarPracticeGoal(card, fields);
  const grammarForm = fields["문형"] || card.front;
  const confusingForms = [...new Set(curatedDistractors.flatMap((distractor) => candidates
    .filter((candidate) => [
      candidate.fields["정답"],
      candidate.fields["텍스트 정답"],
      ...splitFieldList(candidate.fields["허용 정답"] || ""),
    ].includes(distractor))
    .map((candidate) => candidate.fields["문형"])
    .filter(Boolean)))];
  const formPool = confusingForms.length >= 3 ? confusingForms : candidates.map((candidate) => candidate.fields["문형"]);
  const lessonExample = fields["예문"] || "";
  const exampleAnswerIndex = grammarAnswer && !grammarAnswer.includes("、") ? lessonExample.lastIndexOf(grammarAnswer) : -1;
  const transferPrompt = exampleAnswerIndex >= 0
    ? lessonExample.slice(0, exampleAnswerIndex) + "（　）" + lessonExample.slice(exampleAnswerIndex + grammarAnswer.length)
    : "";
  const blankStep = step(
    "blank",
    "1 · 조건에 맞는 형태 완성",
    card.front,
    "출제 조건과 문장을 함께 보고 빈칸에 들어갈 표현을 고르세요.",
    grammarAnswer,
    curatedDistractors.length >= 3 ? curatedDistractors : candidates.map((candidate) => candidate.fields["정답"] || candidate.fields["정답 예"]),
    "정답은 " + grammarAnswer + "입니다. " + (fields["접속"] || fields["기능"] || ""),
    { goal: grammarGoal },
  );
  const transferStep = transferPrompt && transferPrompt !== card.front
    ? step(
        "transfer",
        "2 · 다른 예문에 적용",
        transferPrompt,
        "같은 출제 조건을 다른 명사·형용사·동사에도 적용하세요.",
        grammarAnswer,
        curatedDistractors.length >= 3 ? curatedDistractors : candidates.map((candidate) => candidate.fields["정답"] || candidate.fields["정답 예"]),
        "정답은 " + grammarAnswer + "입니다. 완성 예문: " + lessonExample + (fields["예문 뜻"] ? " (" + fields["예문 뜻"] + ")" : ""),
        { goal: grammarGoal },
      )
    : step(
        "nuance",
        "2 · 유사 문형 구별",
        grammarGoal,
        "설명한 기능과 사용 조건에 맞는 일본어 문형을 고르세요.",
        grammarForm,
        formPool,
        "이 기능에 맞는 목표 문형은 " + grammarForm + "입니다. " + (fields["대조"] || ""),
        { goal: grammarGoal },
      );
  const contextStep = step(
    "context",
    "3 · 문맥에서 표현 선택",
    contextPrompt,
    "출제 조건을 유지하면서 앞뒤 문맥과 시간·상황에 맞는 표현을 고르세요.",
    contextAnswer,
    contextOptions.length >= 3 ? contextOptions : curatedDistractors,
    (fields["기능"] || "") + (fields["대표 오류"] ? " 주의: " + fields["대표 오류"] : ""),
    { goal: grammarGoal },
  );
  const productionStep = step(
    "production",
    "3 · 한국어에서 문장 선택",
    productionCue,
    "출제 조건과 한국어 뜻에 모두 맞는 자연스러운 일본어 문장을 고르세요.",
    productionAnswer,
    productionPool.map((candidate) => candidate.fields["산출 정답"] || candidate.fields["배열 정답"]),
    "자연스러운 문장은 " + productionAnswer + "입니다. " + (fields["대조"] || ""),
    { goal: grammarGoal },
  );
  const finalStep = contextPrompt !== card.front && contextPrompt !== transferStep.prompt
    ? contextStep
    : productionStep;
  return {
    steps: [
      blankStep,
      transferStep,
      finalStep,
    ],
  };
}

export function testPrompt(card, candidateCards = [], options = {}) {
  const fields = parseBackFields(card.back);
  const seed = `${card.id}:${card.reps || 0}`;
  const base = {
    id: seed,
    errorType: "recall",
    kind: "input",
    mode: "meaning-input",
    label: "한국어 뜻 쓰기",
    instruction: "아래 일본어의 핵심 뜻을 한국어로 쓰세요.",
    cueLabel: "일본어",
    cue: card.front,
    placeholder: "한국어 뜻만 입력",
    expectedFormat: "한국어",
    hint: "품사와 문맥 속 쓰임을 떠올려 보세요.",
    options: [],
  };
  let acceptedAnswers = [];
  let correctOptionId = null;

  if (card.deck === "vocabulary") {
    const reading = fields["히라가나 읽기"] || card.front;
    const meaning = fields["뜻"] || "";
    const meaningAnswers = meaningAcceptedAnswers(fields);
    const partOfSpeech = fields["품사"] || "어휘";
    const meaningPool = candidateCards.map((candidate) => parseBackFields(candidate.back)["뜻"]).filter(Boolean);
    const hasKanji = /[一-龯々]/u.test(card.front);
    const hasKatakana = /[ァ-ヶー]/u.test(card.front);
    const cycle = hasKanji
      ? ["reading-input", "meaning-input", "meaning-choice", "production-input"]
      : hasKatakana
        ? ["production-input", "meaning-input", "meaning-choice"]
        : ["meaning-input", "meaning-choice", "production-input"];
    let facetMode = ({ reading: "reading-input", meaning: "meaning-input", form: "production-input" })[options.facet];
    if (options.facet === "reading" && !hasKanji) {
      facetMode = hasKatakana ? "production-input" : "meaning-input";
    }
    const mode = facetMode || cycle[(card.reps || 0) % cycle.length];

    if (mode === "reading-input") {
      Object.assign(base, {
        errorType: "reading", mode, label: "히라가나 읽기",
        instruction: "아래 일본어의 읽기를 히라가나로 정확히 쓰세요.",
        cueLabel: "표기", cue: card.front, placeholder: "히라가나만 입력", expectedFormat: "히라가나",
        hint: vocabularyReadingHint(reading, partOfSpeech),
      });
      acceptedAnswers = [reading];
    } else if (mode === "production-input") {
      Object.assign(base, {
        errorType: "form", mode, label: hasKatakana ? "가타카나 쓰기" : "일본어 표기 쓰기",
        instruction: hasKatakana
          ? "아래 뜻에 맞는 단어를 가타카나로 정확히 쓰세요."
          : "아래 뜻에 맞는 일본어 단어를 가나·한자로 정확히 쓰세요.",
        cueLabel: "한국어 뜻", cue: meaning, placeholder: hasKatakana ? "가타카나로 입력" : "일본어로 입력",
        expectedFormat: hasKatakana ? "가타카나" : "가나·한자",
        hint: vocabularyFormHint(card.front, partOfSpeech, hasKatakana),
      });
      acceptedAnswers = [card.front];
    } else if (mode === "meaning-choice") {
      const choice = makeChoice(meaning, meaningPool, seed);
      Object.assign(base, {
        errorType: "meaning", kind: "choice", mode, label: "한국어 뜻 고르기",
        instruction: "아래 일본어와 뜻이 같은 항목을 하나 고르세요.",
        cueLabel: "일본어", cue: card.front, placeholder: "", expectedFormat: "객관식 1개 선택", options: choice.options,
        hint: vocabularyMeaningHint(fields, meaningAnswers.length ? meaningAnswers : [meaning], partOfSpeech),
      });
      acceptedAnswers = [meaning];
      correctOptionId = choice.correctOptionId;
    } else {
      Object.assign(base, {
        errorType: "meaning",
        hint: vocabularyMeaningHint(fields, meaningAnswers.length ? meaningAnswers : [meaning], partOfSpeech),
      });
      acceptedAnswers = meaningAnswers.length ? meaningAnswers : [meaning];
    }
  } else if (card.deck === "kanji") {
    const core = coreWordParts(fields["핵심 단어"] || "");
    const meaning = fields["단어 뜻"] || fields["뜻"] || "";
    const cycle = ["reading-input", "meaning-choice", "production-input"];
    const mode = cycle[(card.reps || 0) % cycle.length];
    if (mode === "reading-input") {
      Object.assign(base, {
        errorType: "reading", mode, label: "핵심 단어 읽기",
        instruction: "아래 한자 단어의 읽기를 히라가나로 정확히 쓰세요.",
        cueLabel: "핵심 단어", cue: core.word || card.front, placeholder: "히라가나만 입력", expectedFormat: "히라가나",
        hint: `첫 글자: ${[...(core.reading || fields["훈독"] || fields["음독"] || "")][0] || "?"}`,
      });
      acceptedAnswers = [core.reading || fields["훈독"] || fields["음독"]].filter(Boolean);
    } else if (mode === "production-input") {
      Object.assign(base, {
        errorType: "form", mode, label: "한자 단어 쓰기",
        instruction: "아래 뜻에 맞는 핵심 단어를 한자가 포함된 표기로 쓰세요.",
        cueLabel: "한국어 뜻", cue: meaning, placeholder: "한자가 포함된 단어 입력", expectedFormat: "한자 포함 일본어",
        hint: `첫 글자: ${[...(core.word || card.front)][0] || "?"}`,
      });
      acceptedAnswers = [core.word || card.front];
    } else {
      const meaningPool = candidateCards.map((candidate) => {
        const candidateFields = parseBackFields(candidate.back);
        return candidateFields["단어 뜻"] || candidateFields["뜻"];
      }).filter(Boolean);
      const choice = makeChoice(meaning, meaningPool, seed);
      Object.assign(base, {
        errorType: "meaning", kind: "choice", mode, label: "한자 뜻 고르기",
        instruction: "아래 한자가 들어간 핵심 단어의 뜻을 고르세요.",
        cueLabel: "한자", cue: core.word || card.front, placeholder: "", expectedFormat: "객관식 1개 선택", options: choice.options,
        hint: core.reading ? `핵심 단어 읽기: ${core.reading}` : "핵심 단어를 떠올려 보세요.",
      });
      acceptedAnswers = [meaning];
      correctOptionId = choice.correctOptionId;
    }
  } else if (card.deck === "grammar") {
    const correct = fields["정답"] || fields["정답 예"] || "";
    const accepted = grammarAcceptedAnswers(fields);
    const grammarGoal = grammarPracticeGoal(card, fields);
    const curatedDistractors = splitFieldList(fields["오답 선지"] || "");
    const grammarPool = curatedDistractors.length >= 3 ? curatedDistractors : candidateCards.map((candidate) => {
      const candidateFields = parseBackFields(candidate.back);
      return candidateFields["정답"] || candidateFields["정답 예"];
    }).filter(Boolean);
    const availableModes = ["grammar-form-input", "grammar-choice"];
    if (fields["배열 정답"] && splitFieldList(fields["배열 조각"]).length) availableModes.push("grammar-order");
    if (fields["텍스트 문제"] && fields["텍스트 정답"] && splitFieldList(fields["텍스트 선지"]).length) availableModes.push("grammar-text-choice");
    if (fields["산출 지시"] && fields["산출 정답"]) availableModes.push("grammar-production");
    const mode = availableModes[(card.reps || 0) % availableModes.length];
    if (mode === "grammar-choice") {
      const choice = makeChoice(correct, grammarPool, seed);
      Object.assign(base, {
        errorType: "nuance", kind: "choice", mode, label: "문법 의미·형태 구별",
        instruction: "문맥과 접속에 가장 알맞은 문법 표현을 하나 고르세요.",
        goal: grammarGoal,
        cueLabel: "문맥 문제", cue: card.front, placeholder: "", expectedFormat: "객관식 1개 선택", options: choice.options,
        hint: `기능: ${fields["기능"] || "문장의 시제와 품사를 확인하세요"}`,
      });
      correctOptionId = choice.correctOptionId;
      acceptedAnswers = [correct];
    } else if (mode === "grammar-order") {
      const pieces = splitFieldList(fields["배열 조각"]);
      Object.assign(base, {
        errorType: "word_order", kind: "order", mode, label: "문장 배열",
        instruction: "조각을 자연스러운 순서대로 눌러 일본어 문장을 완성하세요.",
        goal: grammarGoal,
        cueLabel: "목표 의미", cue: fields["산출 지시"] || fields["예문 뜻"] || fields["기능"], placeholder: "", expectedFormat: "문장 조각 순서", options: makeOrderOptions(pieces, seed),
        hint: `접속: ${fields["접속"] || "수식어와 서술어의 위치를 확인하세요"}`,
      });
      acceptedAnswers = [fields["배열 정답"]];
    } else if (mode === "grammar-text-choice") {
      const textCorrect = fields["텍스트 정답"];
      const choice = makeChoice(textCorrect, splitFieldList(fields["텍스트 선지"]), seed);
      Object.assign(base, {
        errorType: "cohesion", kind: "choice", mode, label: "텍스트 문법",
        instruction: "앞뒤 문장의 흐름에 가장 알맞은 표현을 하나 고르세요.",
        goal: grammarGoal,
        cueLabel: "짧은 글", cue: fields["텍스트 문제"], placeholder: "", expectedFormat: "객관식 1개 선택", options: choice.options,
        hint: "앞 문장과 뒤 문장의 이유·대조·시간 관계를 확인하세요.",
      });
      acceptedAnswers = [textCorrect];
      correctOptionId = choice.correctOptionId;
    } else if (mode === "grammar-production") {
      Object.assign(base, {
        errorType: "usage", kind: "input", mode, label: "채팅 문장 쓰기",
        instruction: `배운 문형 ‘${fields["문형"] || fields["기능"] || "목표 문법"}’을 사용해 아래 뜻을 자연스러운 일본어로 쓰세요.`,
        goal: grammarGoal,
        cueLabel: "한국어 뜻", cue: fields["산출 지시"], placeholder: "완전한 일본어 문장 입력", expectedFormat: "일본어 완전 문장",
        hint: `접속: ${fields["접속"] || "목표 문형의 앞말 활용을 확인하세요"}`,
      });
      acceptedAnswers = [fields["산출 정답"]];
    } else {
      const blankCount = (card.front.match(/（　）/gu) || []).length;
      Object.assign(base, {
        errorType: "connection", kind: "input", mode, label: "문법 빈칸 쓰기",
        instruction: blankCount > 1
          ? "모든 빈칸의 답을 앞에서부터 、로 구분해 쓰세요. 빈칸 하나만 맞히면 오답입니다."
          : "문장이 자연스럽게 완성되도록 빈칸에 들어갈 일본어 표현만 쓰세요.",
        goal: grammarGoal,
        cueLabel: "빈칸 문제", cue: card.front, placeholder: blankCount > 1 ? "예: に、で" : "일본어 표현만 입력", expectedFormat: blankCount > 1 ? `일본어 ${blankCount}개` : "일본어 문법 표현",
        hint: `접속: ${fields["접속"] || fields["기능"] || "문장의 시제와 품사를 확인하세요"}`,
      });
      acceptedAnswers = accepted.length ? accepted : [correct];
    }
  } else {
    const hasBlank = /[（(]\s*[　＿_]*\s*[）)]/u.test(card.front);
    Object.assign(base, hasBlank ? {
      errorType: "form", mode: "correction-input", label: "빈칸 표현 쓰기",
      instruction: "문장이 자연스럽게 완성되도록 빈칸에 들어갈 일본어 표현만 쓰세요.", cueLabel: "빈칸 문제", cue: card.front,
      placeholder: "빈칸에 들어갈 일본어 표현", expectedFormat: "일본어 표현",
      hint: "조사와 활용을 먼저 확인하세요.",
    } : {
      errorType: "usage", mode: "correction-input", label: "자연스러운 문장 쓰기",
      instruction: "아래 문장을 자연스러운 일본어로 고쳐 쓰세요.", cueLabel: "수정할 문장", cue: card.front,
      placeholder: "고친 일본어 문장 입력", expectedFormat: "일본어 문장",
      hint: "조사와 활용을 먼저 확인하세요.",
    });
    acceptedAnswers = correctionAcceptedAnswers(fields, card.back);
  }

  return {
    publicPrompt: base,
    answer: {
      ...base,
      acceptedAnswers: acceptedAnswers.filter(Boolean),
      correctOptionId,
    },
  };
}

function normalizeResponse(value = "") {
  return String(value)
    .normalize("NFKC")
    .trim()
    .replace(/[\s。、，,.!?！？「」『』“”‘’"']+/gu, "")
    .toLocaleLowerCase("ko-KR");
}

function responseDistance(left = "", right = "") {
  const source = [...left];
  const target = [...right];
  const previous = Array.from({ length: target.length + 1 }, (_, index) => index);
  for (let sourceIndex = 1; sourceIndex <= source.length; sourceIndex++) {
    const current = [sourceIndex];
    for (let targetIndex = 1; targetIndex <= target.length; targetIndex++) {
      current[targetIndex] = Math.min(
        current[targetIndex - 1] + 1,
        previous[targetIndex] + 1,
        previous[targetIndex - 1] + (source[sourceIndex - 1] === target[targetIndex - 1] ? 0 : 1),
      );
    }
    previous.splice(0, previous.length, ...current);
  }
  return previous[target.length];
}

function closestAcceptedAnswer(response, acceptedAnswers = []) {
  const normalizedResponse = normalizeResponse(response);
  return acceptedAnswers
    .map((answer) => ({
      answer,
      normalized: normalizeResponse(answer),
      distance: responseDistance(normalizedResponse, normalizeResponse(answer)),
    }))
    .filter((item) => item.normalized)
    .sort((left, right) => left.distance - right.distance || left.normalized.length - right.normalized.length)[0] || null;
}

const koreanMeaningComplements = new Set([
  "한", "하다", "하는", "할", "하게",
  "되다", "되는", "될",
  "이다", "인",
]);

function koreanMeaningPartialMatch(response, acceptedAnswers = []) {
  const normalizedResponse = normalizeResponse(response);
  if (!/^[가-힣]+$/u.test(normalizedResponse) || normalizedResponse.length < 2) return null;
  for (const answer of acceptedAnswers) {
    const normalizedAnswer = normalizeResponse(answer);
    if (!/^[가-힣]+$/u.test(normalizedAnswer) || normalizedAnswer === normalizedResponse) continue;
    if (normalizedAnswer.startsWith(normalizedResponse)) {
      const missing = normalizedAnswer.slice(normalizedResponse.length);
      if (koreanMeaningComplements.has(missing)) return { answer, normalizedAnswer, missing, extra: "" };
    }
  }
  return null;
}

function responseCorrection(response, acceptedAnswer) {
  const submitted = [...normalizeResponse(response)];
  const expected = [...normalizeResponse(acceptedAnswer)];
  let prefix = 0;
  while (prefix < submitted.length && prefix < expected.length && submitted[prefix] === expected[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < submitted.length - prefix
    && suffix < expected.length - prefix
    && submitted[submitted.length - 1 - suffix] === expected[expected.length - 1 - suffix]
  ) suffix++;
  const submittedDifference = submitted.slice(prefix, submitted.length - suffix || submitted.length).join("");
  const expectedDifference = expected.slice(prefix, expected.length - suffix || expected.length).join("");
  if (!submittedDifference && expectedDifference) return `답 끝의 누락 부분은 ‘${expectedDifference}’입니다.`;
  if (submittedDifference && !expectedDifference) return `답 끝의 불필요한 부분은 ‘${submittedDifference}’입니다.`;
  if (submittedDifference && expectedDifference) return `‘${submittedDifference}’ 부분을 ‘${expectedDifference}’(으)로 고쳐야 합니다.`;
  return `표준 답안은 ‘${acceptedAnswer}’입니다.`;
}

function responseMatch(test, submission = {}) {
  if (submission.gaveUp) return { type: "gave_up", matchedAnswer: "" };
  if (test.kind === "choice") {
    const exact = Boolean(submission.selectedOptionId) && submission.selectedOptionId === test.correctOptionId;
    return { type: exact ? "exact" : "incorrect", matchedAnswer: "" };
  }
  const normalizedResponse = normalizeResponse(submission.response);
  if (!normalizedResponse) return { type: "incorrect", matchedAnswer: "" };
  const exactAnswer = (test.acceptedAnswers || []).find((accepted) => normalizeResponse(accepted) === normalizedResponse);
  if (exactAnswer) return { type: "exact", matchedAnswer: exactAnswer };
  if (test.mode === "meaning-input") {
    const partial = koreanMeaningPartialMatch(submission.response, test.acceptedAnswers);
    if (partial) return { type: "partial", matchedAnswer: partial.answer, ...partial };
  }
  const closest = closestAcceptedAnswer(submission.response, test.acceptedAnswers);
  return { type: "incorrect", matchedAnswer: closest?.answer || "" };
}

function editDistance(leftValue, rightValue) {
  const left = [...leftValue];
  const right = [...rightValue];
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row++) {
    const current = [row];
    for (let column = 1; column <= right.length; column++) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous.splice(0, previous.length, ...current);
  }
  return previous[right.length];
}

function typoRetryCandidate(test, submission, match) {
  if (match.type !== "incorrect" || submission.retryUsed || test.kind !== "input") return false;
  if (!["reading-input", "production-input", "grammar-form-input"].includes(test.mode)) return false;
  const response = normalizeResponse(submission.response);
  if ([...response].length < 2) return false;
  return (test.acceptedAnswers || []).some((answer) => {
    const expected = normalizeResponse(answer);
    return [...expected].length >= 3 && editDistance(response, expected) === 1;
  });
}

function gradingFeedback(test, submission, match) {
  const response = String(submission.response || "").trim();
  if (match.type === "gave_up") {
    return {
      label: "정답 미제출",
      basis: "‘모름 · 정답 보기’를 선택해 회상 성공으로 채점하지 않았습니다.",
      correction: "정답을 확인한 뒤 같은 카드를 짧은 간격으로 다시 복습합니다.",
    };
  }
  if (match.type === "exact") {
    return {
      label: "정확 일치",
      basis: test.kind === "choice" ? "선택한 답이 정답 선지와 일치합니다." : "입력한 답이 표준 답안 또는 등록된 허용 답안과 일치합니다.",
      correction: "",
    };
  }
  if (match.type === "partial") {
    const correction = match.missing
      ? `‘${response}’ 뒤에 ‘${match.missing}’을 추가해야 합니다. 표준 뜻은 ‘${match.answer}’입니다.`
      : `‘${response}’에서 불필요한 ‘${match.extra}’을 덜어내야 합니다. 표준 뜻은 ‘${match.answer}’입니다.`;
    return {
      label: "핵심 뜻 일치 · 표현 보완",
      basis: "핵심 의미는 회상했지만, 한국어 뜻을 완성하는 필수 표현이 빠졌거나 덧붙었습니다. 완전 오답 대신 부분 정답으로 인정합니다.",
      correction,
    };
  }
  const formatBasis = test.mode === "meaning-input"
    ? "입력한 한국어 뜻이 표준 뜻 또는 등록된 유의 표현과 일치하지 않습니다."
    : test.mode === "reading-input"
      ? "읽기 문제는 가나를 글자 단위로 정확히 입력해야 합니다."
      : test.mode === "production-input"
        ? "표기 문제는 요구된 가나·한자 형태를 정확히 입력해야 합니다."
        : "입력한 답이 이 문항의 표준 답안 또는 허용 답안과 일치하지 않습니다.";
  return {
    label: "불일치",
    basis: formatBasis,
    correction: match.matchedAnswer && response ? responseCorrection(response, match.matchedAnswer) : "정답을 확인하고 빠진 의미나 표기를 비교해 보세요.",
  };
}

function expectedInputLength(test) {
  if (test.kind !== "input") return 0;
  const lengths = (test.acceptedAnswers || [])
    .map((answer) => [...normalizeResponse(answer)].length)
    .filter((length) => length > 0);
  return lengths.length ? Math.min(...lengths) : 1;
}

function timingThresholds(test) {
  const easyStartMs = 5_000;
  const goodStartMs = 12_000;
  const inputLength = expectedInputLength(test);
  let easyTypingMs;
  let goodTypingMs;

  if (test.mode === "grammar-text-choice") {
    easyTypingMs = 5_000;
    goodTypingMs = 13_000;
  } else if (test.kind === "choice") {
    easyTypingMs = 3_000;
    goodTypingMs = 8_000;
  } else if (test.kind === "order") {
    const pieces = Math.max(1, test.options?.length || 1);
    easyTypingMs = 10_000 + pieces * 2_000;
    goodTypingMs = 20_000 + pieces * 3_000;
  } else if (test.mode === "grammar-production" || test.mode === "correction-input") {
    easyTypingMs = Math.min(45_000, 12_000 + inputLength * 1_600);
    goodTypingMs = Math.min(80_000, 24_000 + inputLength * 2_500);
  } else if (["production-input", "grammar-form-input"].includes(test.mode)) {
    easyTypingMs = Math.min(35_000, 8_000 + inputLength * 1_500);
    goodTypingMs = Math.min(65_000, 16_000 + inputLength * 2_300);
  } else {
    easyTypingMs = Math.min(30_000, 6_000 + inputLength * 1_400);
    goodTypingMs = Math.min(55_000, 12_000 + inputLength * 2_200);
  }

  return {
    easyStartMs,
    goodStartMs,
    easyTypingMs,
    goodTypingMs,
    easyTotalMs: easyStartMs + easyTypingMs,
    goodTotalMs: goodStartMs + goodTypingMs,
    inputLength,
  };
}

export function assessResponse(test, submission = {}) {
  const elapsedMs = Math.max(0, Math.min(600_000, Number(submission.elapsedMs) || 0));
  const submittedFirstActionMs = Number(submission.firstActionMs);
  const firstActionMs = Math.max(0, Math.min(elapsedMs, Number.isFinite(submittedFirstActionMs) ? submittedFirstActionMs : elapsedMs));
  const typingMs = Math.max(0, elapsedMs - firstActionMs);
  const hintUsed = Boolean(submission.hintUsed);
  const gaveUp = Boolean(submission.gaveUp);
  const match = responseMatch(test, submission);
  const correct = match.type === "exact" || match.type === "partial";
  const thresholds = timingThresholds(test);
  const feedback = gradingFeedback(test, submission, match);

  if (typoRetryCandidate(test, submission, match)) {
    return {
      correct: false, rating: null, retryWithoutReveal: true,
      memoryLabel: "입력 실수 확인", reason: "정답은 공개하지 않았습니다. 오타인지 확인할 수 있도록 한 번만 다시 입력하세요.",
      matchType: match.type, matchedAnswer: match.matchedAnswer, feedback: {
        label: "오타 가능성", basis: "정답과 한 글자 차이가 있지만 기억 오류일 수도 있어 재입력으로 확인합니다.", correction: "",
      },
      elapsedMs, firstActionMs, typingMs, hintUsed, thresholds,
    };
  }

  if (!correct) {
    return {
      correct: false, rating: "again", memoryLabel: "기억 못함", reason: gaveUp ? "정답을 떠올리지 못해 정답 보기를 선택했습니다." : "핵심 정답이 틀렸거나 빠졌습니다.",
      matchType: match.type, matchedAnswer: match.matchedAnswer, feedback,
      elapsedMs, firstActionMs, typingMs, hintUsed, thresholds,
    };
  }
  if (match.type === "partial") {
    return {
      correct: true, rating: "hard", memoryLabel: "뜻은 기억 · 표현 보완", reason: "핵심 의미는 맞아 부분 정답으로 인정했지만, 완전한 뜻 표현을 보완해야 합니다.",
      matchType: match.type, matchedAnswer: match.matchedAnswer, feedback,
      elapsedMs, firstActionMs, typingMs, hintUsed, thresholds,
    };
  }
  if (submission.retryUsed) {
    return {
      correct: true, rating: "hard", memoryLabel: "입력 실수 보완", reason: "정답을 보지 않고 재입력하여 맞혔으므로 완전 실패 대신 Hard로 기록합니다.",
      matchType: match.type, matchedAnswer: match.matchedAnswer, feedback,
      elapsedMs, firstActionMs, typingMs, hintUsed, retryUsed: true, thresholds,
    };
  }
  if (hintUsed) {
    return {
      correct: true, rating: "hard", memoryLabel: "힌트로 기억", reason: "힌트를 사용한 뒤 정확히 답했습니다.",
      matchType: match.type, matchedAnswer: match.matchedAnswer, feedback,
      elapsedMs, firstActionMs, typingMs, hintUsed, thresholds,
    };
  }
  if (test.kind === "choice") {
    return {
      correct: true, rating: "good", memoryLabel: "객관식 확인", reason: "객관식 정답은 운에 의한 성공 가능성이 있어 Easy로 올리지 않고 후속 회상을 예약합니다.",
      matchType: match.type, matchedAnswer: match.matchedAnswer, feedback,
      elapsedMs, firstActionMs, typingMs, hintUsed, thresholds,
    };
  }
  if (firstActionMs <= thresholds.easyStartMs && typingMs <= thresholds.easyTypingMs) {
    return {
      correct: true, rating: "easy", memoryLabel: "완벽히 기억", reason: "5초 안에 회상을 시작하고 정답 길이를 반영한 빠른 입력시간 안에 정확히 답했습니다.",
      matchType: match.type, matchedAnswer: match.matchedAnswer, feedback,
      elapsedMs, firstActionMs, typingMs, hintUsed, thresholds,
    };
  }
  return {
    correct: true, rating: "good", memoryLabel: "정확히 기억", reason: "힌트 없이 정확히 답했습니다. 응답시간은 통계로만 기록하고 정답 등급을 낮추지 않습니다.",
    matchType: match.type, matchedAnswer: match.matchedAnswer, feedback,
    elapsedMs, firstActionMs, typingMs, hintUsed, thresholds,
  };
}

function cardWithTestPrompt(id, { reveal = false, facet = null, memorySkill = null } = {}) {
  const db = openDatabase({ dbPath });
  try {
    const source = getCard(db, id);
    const card = source ? { ...source, tags_json: JSON.stringify(source.tags || []) } : null;
    if (!card || card.suspended) return null;
    const allCards = listCards(db)
      .filter((candidate) => !candidate.suspended)
      .map((candidate) => ({ ...candidate, tags_json: JSON.stringify(candidate.tags || []) }));
    const candidates = allCards
      .filter((candidate) => candidate.deck === card.deck && candidate.id !== card.id);
    const promptFacet = facet || (["reading", "meaning", "form"].includes(memorySkill) ? memorySkill : null);
    const prompt = testPrompt(card, candidates, { facet: promptFacet });
    const memory = memorySkill ? getMemoryState(db, card.id, memorySkill) : null;
    const memoryStatus = memory ? {
      skill: memory.skill,
      dueDate: dueDateKst(memory.due_at),
      confirmedSuccesses: memory.confirmed_successes,
      provisional: memory.provisional,
      bootstrap: memory.bootstrap,
      retrievability: Math.round(memoryRetrievability(memory, new Date()) * 100),
      scheduledDays: memory.scheduled_days,
      lapses: memory.lapses,
    } : null;
    const publicCard = {
      id: card.id, deck: card.deck, card_type: card.card_type, front: card.front,
      state: card.state, due: card.due, lapses: card.lapses, firstTestFacet: facet,
      memorySkill, memoryMature: Boolean(memory && !memory.provisional && memory.confirmed_successes >= 2),
      memoryStatus,
    };
    return reveal
      ? {
          ...publicCard,
          back: card.back,
          test: prompt.answer,
          kanjiComposition: kanjiComposition(card, allCards),
          vocabularyRelations: vocabularyRelations(card, allCards),
        }
      : { ...publicCard, prompt: prompt.publicPrompt };
  } finally { db.close(); }
}

function cardAnswer(id, facet = null, memorySkill = null) {
  return cardWithTestPrompt(id, { reveal: true, facet, memorySkill });
}

function cardWithLearningPractice(id) {
  const db = openDatabase({ dbPath });
  try {
    const source = getCard(db, id);
    const card = source ? { ...source, tags_json: JSON.stringify(source.tags || []) } : null;
    if (!card || card.suspended) return null;
    const allCards = listCards(db)
      .filter((candidate) => !candidate.suspended)
      .map((candidate) => ({ ...candidate, tags_json: JSON.stringify(candidate.tags || []) }));
    const candidates = allCards
      .filter((candidate) => candidate.deck === card.deck && candidate.id !== card.id);
    return {
      id: card.id, deck: card.deck, card_type: card.card_type, front: card.front,
      back: card.back, state: card.state, due: card.due, lapses: card.lapses,
      practice: learningPractice(card, candidates),
      kanjiComposition: kanjiComposition(card, allCards),
      vocabularyRelations: vocabularyRelations(card, allCards),
      usageGuide: card.deck === "vocabulary"
        ? (() => {
            const row = db.prepare("SELECT guide_json FROM word_usage_profiles WHERE card_id=?").get(card.id);
            try { return row ? JSON.parse(row.guide_json) : null; } catch { return null; }
          })()
        : null,
    };
  } finally {
    db.close();
  }
}

export function buildStaticCatalog() {
  const db = openDatabase({ dbPath });
  try {
    const allCards = listCards(db)
      .filter((candidate) => !candidate.suspended)
      .map((candidate) => ({ ...candidate, tags_json: JSON.stringify(candidate.tags || []) }));
    const cardsByDeck = new Map(
      ["vocabulary", "kanji", "grammar", "line_error"].map((deck) => [
        deck,
        allCards.filter((card) => card.deck === deck),
      ]),
    );
    const usageGuides = new Map(
      db.prepare("SELECT card_id,guide_json FROM word_usage_profiles").all().map((row) => {
        try { return [row.card_id, JSON.parse(row.guide_json)]; }
        catch { return [row.card_id, null]; }
      }),
    );

    const cards = allCards.map((card) => {
      const candidates = (cardsByDeck.get(card.deck) || []).filter((candidate) => candidate.id !== card.id);
      const facets = card.deck === "vocabulary" ? ["reading", "meaning", "form"] : ["default"];
      const tests = Object.fromEntries(facets.map((facet) => {
        const generated = testPrompt(card, candidates, { facet: facet === "default" ? null : facet });
        return [facet, generated];
      }));
      return {
        id: card.id,
        deck: card.deck,
        cardType: card.card_type,
        front: card.front,
        back: card.back,
        tags: card.tags || [],
        due: card.due,
        lapses: card.lapses || 0,
        source: card.source || "",
        teaching: {
          practice: learningPractice(card, candidates),
          kanjiComposition: kanjiComposition(card, allCards),
          vocabularyRelations: vocabularyRelations(card, allCards),
          usageGuide: card.deck === "vocabulary" ? usageGuides.get(card.id) || null : null,
        },
        tests,
      };
    });

    return {
      version: 1,
      generatedAt: timestampKst(),
      cards,
    };
  } finally {
    db.close();
  }
}

function overview(date = todayKst(), curriculumDay = null) {
  const dueArgs = ["due", "--date", date];
  if (curriculumDay) dueArgs.push("--curriculum-day", String(curriculumDay));
  const due = runScheduler(dueArgs);
  const database = databaseSummary();
  const distributedQueueKinds = new Set(["delayed-first-test", "closing-first-test"]);
  const scheduledReview = due.test_cards.find((card) => !distributedQueueKinds.has(card.queue_kind)) || null;
  const delayedTests = due.test_cards.filter((card) => distributedQueueKinds.has(card.queue_kind));
  const teachingCards = due.study_cards;
  const db = openDatabase({ dbPath });
  const profileId = getActiveProfileId(db);
  let activeProfile = null;
  let selectedKind = scheduledReview ? "test" : null;
  let selectedQueueCard = scheduledReview;
  try {
    activeProfile = getProfile(db, profileId);
    if (!scheduledReview && delayedTests.length && teachingCards.length) {
      const recent = db.prepare(`
        SELECT event FROM reviews
        WHERE profile_id=? AND date=? AND event IN ('teach','facet_review')
        ORDER BY id DESC LIMIT 3
      `).all(profileId, date).map((row) => row.event === "teach" ? "teach" : "test");
      const streak = recent.findIndex((kind) => kind !== recent[0]);
      const streakLength = streak < 0 ? recent.length : streak;
      if (recent[0] === "teach" && streakLength >= 2) selectedKind = "test";
      else if (recent[0] === "test" && streakLength >= 2) selectedKind = "teach";
      else selectedKind = Number(db.prepare("SELECT COUNT(*) AS count FROM reviews WHERE profile_id=?").get(profileId).count) % 3 === 0 ? "test" : "teach";
      const pool = selectedKind === "test" ? delayedTests : teachingCards;
      const seed = Number(db.prepare("SELECT COUNT(*) AS count FROM reviews WHERE profile_id=?").get(profileId).count);
      selectedQueueCard = [...pool].sort((left, right) => stableHash(`${seed}|${left.id}`) - stableHash(`${seed}|${right.id}`))[0];
    } else if (!scheduledReview && delayedTests.length) {
      selectedKind = "test";
      selectedQueueCard = delayedTests[0];
    } else if (!scheduledReview && teachingCards.length) {
      selectedKind = "teach";
      selectedQueueCard = teachingCards[0];
    }
  } finally {
    db.close();
  }
  const testCard = selectedKind === "test" && selectedQueueCard
    ? cardWithTestPrompt(selectedQueueCard.id, {
        facet: selectedQueueCard.first_test_facet,
        memorySkill: selectedQueueCard.review_skill || null,
      })
    : null;
  const teachingCard = selectedKind === "teach" && selectedQueueCard ? cardWithLearningPractice(selectedQueueCard.id) : null;
  const lessonDecks = ["vocabulary", "kanji", "grammar"];
  const lessonProgressByDeck = Object.fromEntries(lessonDecks.map((deck) => {
    const total = Number(due.day_status?.expected?.[deck] || 0);
    const completed = Math.min(total, Number(due.day_status?.tested?.[deck] || 0));
    return [deck, { completed, total, remaining: Math.max(0, total - completed), complete: total > 0 && completed >= total }];
  }));
  const firstTestTotal = lessonDecks.reduce((sum, deck) => sum + lessonProgressByDeck[deck].total, 0);
  const firstTestCompleted = lessonDecks.reduce((sum, deck) => sum + lessonProgressByDeck[deck].completed, 0);
  return {
    date,
    profile: activeProfile,
    course: {
      completed: due.completed_sessions,
      total: due.total_sessions,
      week: due.curriculum_week,
      day: due.curriculum_session,
      progress: due.completed_sessions / Math.max(1, due.total_sessions),
      readyThrough: due.ready_through,
      activeDay: due.active_curriculum_day,
      dayStatus: due.day_status,
      advanceAvailable: due.total_actions === 0 && due.curriculum_session <= due.ready_through,
    },
    today: {
      reviews: due.review_count,
      firstTests: due.first_test_count,
      newTotal: due.study_count,
      totalActions: due.total_actions,
      pendingFacetCards: due.pending_facet_cards || 0,
      byDeck: due.by_deck,
      adaptive: due.adaptive_load,
      learningProgress: {
        byDeck: lessonProgressByDeck,
        vocabularyFacets: due.vocabulary_facets,
        firstTests: {
          completed: firstTestCompleted,
          total: firstTestTotal,
          remaining: Math.max(0, firstTestTotal - firstTestCompleted),
          complete: firstTestTotal > 0 && firstTestCompleted >= firstTestTotal,
        },
      },
    },
    nextAction: testCard
      ? { kind: "test", card: testCard }
      : teachingCard
        ? { kind: "teach", card: teachingCard }
        : null,
    queue: {
      tests: due.test_cards.slice(0, 12),
      teaching: due.study_cards.slice(0, 12),
    },
    database,
  };
}

function profileManager({ includeBackups = true } = {}) {
  const db = openDatabase({ dbPath });
  try {
    const activeId = getActiveProfileId(db);
    return {
      activeId,
      active: getProfile(db, activeId),
      items: listProfiles(db, { includeArchived: true }),
      backups: includeBackups ? listBackups(dbPath).slice(0, 12) : [],
    };
  } finally {
    db.close();
  }
}

function assessmentManager() {
  const db = openDatabase({ dbPath });
  try {
    const profileId = getActiveProfileId(db);
    const completedDay = courseProgress(db).completed_sessions;
    const attempts = db.prepare(`
      SELECT assessment_id,score,total,completed_at
      FROM text_assessment_attempts WHERE profile_id=? ORDER BY id DESC
    `).all(profileId);
    return {
      completedDay,
      items: textAssessments.map((assessment) => ({
        ...publicAssessment(assessment),
        locked: assessment.requiredDay > completedDay,
        latest: attempts.find((attempt) => attempt.assessment_id === assessment.id) || null,
      })),
    };
  } finally {
    db.close();
  }
}

function submitAssessment(body = {}) {
  const assessment = textAssessments.find((item) => item.id === String(body.assessmentId || ""));
  if (!assessment) throw new Error("평가 문항을 찾을 수 없습니다.");
  const db = openDatabase({ dbPath });
  try {
    const profileId = getActiveProfileId(db);
    const completedDay = courseProgress(db).completed_sessions;
    if (assessment.requiredDay > completedDay) throw new Error(`DAY ${assessment.requiredDay} 완료 후 응시할 수 있습니다.`);
    const result = gradeAssessment(assessment, body.answers || {});
    db.prepare(`
      INSERT INTO text_assessment_attempts(profile_id,assessment_id,score,total,answers_json,completed_at)
      VALUES(?,?,?,?,?,?)
    `).run(profileId, assessment.id, result.score, result.total, JSON.stringify(body.answers || {}), timestampKst());
    bumpRevision(db);
    return { ...result, assessmentId: assessment.id, title: assessment.title };
  } finally {
    db.close();
  }
}

function practicalManager() {
  const db = openDatabase({ dbPath });
  try {
    const profileId = getActiveProfileId(db);
    const progress = listPracticalExpressionProgress(db, profileId);
    const attempts = listPracticalExamAttempts(db, profileId);
    const progressById = new Map(progress.map((item) => [item.expressionId, item]));
    const levels = Object.keys(practicalDifficultyLabels);
    let recommendedDifficulty = "low";
    for (const difficulty of levels) {
      const latest = attempts.find((attempt) => attempt.difficulty === difficulty);
      recommendedDifficulty = difficulty;
      if (!latest || latest.accuracy < 70) break;
    }
    const learned = progress.filter((item) => item.learnedAt).length;
    const tested = progress.filter((item) => item.testAttempts > 0).length;
    const remembered = progress.filter((item) => item.testAttempts > 0 && item.lastCorrect).length;
    const weak = progress.filter((item) => item.testAttempts > 0 && item.lastCorrect === false).length;
    return {
      summary: {
        total: practicalExpressions.length,
        learned,
        tested,
        remembered,
        weak,
        attempts: attempts.length,
        recommendedDifficulty,
      },
      categories: practicalCategoryLabels,
      difficulties: practicalDifficultyLabels,
      expressions: publicPracticalCatalog().map((item) => ({
        ...item,
        progress: progressById.get(item.id) || null,
      })),
      exams: practicalExams.map((item) => {
        const scoped = attempts.filter((attempt) => attempt.examId === item.id);
        return {
          ...publicPracticalExam(item),
          latest: scoped[0] || null,
          bestAccuracy: scoped.length ? Math.max(...scoped.map((attempt) => attempt.accuracy)) : null,
          attemptCount: scoped.length,
        };
      }),
    };
  } finally {
    db.close();
  }
}

function learnPracticalExpression(body = {}) {
  const expressionId = String(body.expressionId || "");
  if (!practicalExpressions.some((item) => item.id === expressionId)) throw new Error("실용 표현을 찾을 수 없습니다.");
  const db = openDatabase({ dbPath });
  try {
    const profileId = getActiveProfileId(db);
    return markPracticalExpressionLearned(db, expressionId, profileId);
  } finally {
    db.close();
  }
}

function submitPracticalExam(body = {}) {
  const item = practicalExams.find((entry) => entry.id === String(body.examId || ""));
  if (!item) throw new Error("실용 표현 시험을 찾을 수 없습니다.");
  const answers = body.answers || {};
  if (item.questions.some((itemQuestion) => answers[itemQuestion.id] === undefined || String(answers[itemQuestion.id]).trim() === "")) {
    throw new Error("모든 문항의 답을 입력하거나 선택해 주세요.");
  }
  const result = gradePracticalExam(item, answers);
  const db = openDatabase({ dbPath });
  try {
    const profileId = getActiveProfileId(db);
    const saved = savePracticalExamAttempt(db, item.id, item.difficulty, answers, result, profileId);
    return { ...result, examId: item.id, title: item.title, difficulty: item.difficulty, ...saved };
  } finally {
    db.close();
  }
}

function foundationManager() {
  const db = openDatabase({ dbPath });
  try {
    const profileId = getActiveProfileId(db);
    const attempts = listFoundationAttempts(db, profileId);
    const modules = publicFoundationCatalog().map((module) => ({
      ...module,
      attempts: attempts.filter((attempt) => attempt.moduleId === module.id).length,
      sets: module.sets.map((set) => {
        const scoped = attempts.filter((attempt) => attempt.moduleId === module.id && attempt.setId === set.id);
        return {
          ...set,
          latest: scoped[0] || null,
          bestAccuracy: scoped.length ? Math.max(...scoped.map((attempt) => attempt.accuracy)) : null,
          attemptCount: scoped.length,
        };
      }),
    }));
    return { profileId, modules };
  } finally {
    db.close();
  }
}

function shuffled(items) {
  const values = [...items];
  for (let index = values.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [values[index], values[swap]] = [values[swap], values[index]];
  }
  return values;
}

function foundationQuestions(moduleId, setId, mode = "full") {
  if (!['full', 'weak'].includes(mode)) throw new Error("지원하지 않는 기초 암기 시험 방식입니다.");
  const db = openDatabase({ dbPath });
  try {
    const weakIds = mode === "weak" ? getFoundationWeakItemIds(db, moduleId, setId) : null;
    if (mode === "weak" && !weakIds.length) throw new Error("다시 시험할 약점 항목이 없습니다.");
    return { moduleId, setId, mode, questions: shuffled(publicFoundationQuestions(moduleId, setId, weakIds)) };
  } finally {
    db.close();
  }
}

function submitFoundation(body = {}) {
  const moduleId = String(body.moduleId || "");
  const setId = String(body.setId || "");
  const mode = String(body.mode || "full");
  const responses = Array.isArray(body.responses) ? body.responses : [];
  if (!['full', 'weak'].includes(mode)) throw new Error("지원하지 않는 기초 암기 시험 방식입니다.");
  const db = openDatabase({ dbPath });
  try {
    const weakIds = mode === "weak" ? getFoundationWeakItemIds(db, moduleId, setId) : null;
    if (mode === "weak" && !weakIds.length) throw new Error("다시 시험할 약점 항목이 없습니다.");
    const expected = publicFoundationQuestions(moduleId, setId, weakIds);
    const expectedIds = new Set(expected.map((question) => question.id));
    const submittedIds = new Set(responses.map((response) => String(response.itemId || "")));
    if (responses.length !== expected.length || submittedIds.size !== expectedIds.size || [...expectedIds].some((id) => !submittedIds.has(id))) {
      throw new Error("선택한 범위의 모든 문항을 마친 뒤 결과를 저장해 주세요.");
    }
    const result = gradeFoundationResponses(moduleId, setId, responses);
    const saved = saveFoundationAttempt(db, result, mode);
    return { ...result, ...saved, mode };
  } finally {
    db.close();
  }
}

function changeProfile(body = {}) {
  const action = String(body.action || "update");
  if (["create", "archive"].includes(action)) createVerifiedBackup(dbPath, { reason: `before-profile-${action}` });
  const db = openDatabase({ dbPath });
  try {
    if (action === "create") {
      const created = createProfile(db, body.profile || body);
      switchProfile(db, created.id);
    } else if (action === "switch") {
      switchProfile(db, Number(body.profileId));
    } else if (action === "archive") {
      archiveProfile(db, Number(body.profileId));
    } else if (action === "update") {
      updateProfile(db, Number(body.profileId || getActiveProfileId(db)), body.profile || body);
    } else {
      throw new Error("지원하지 않는 프로필 작업입니다.");
    }
  } finally {
    db.close();
  }
  return profileManager();
}

function json(response, status, value, origin) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) headers["Access-Control-Allow-Origin"] = origin;
  response.writeHead(status, headers);
  response.end(JSON.stringify(value));
}

async function bodyJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 65_536) throw new Error("요청이 너무 큽니다.");
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

export function createServer() {
  migrateLegacyProfile();
  ensureDailyBackup(dbPath);
  return http.createServer(async (request, response) => {
    const origin = request.headers.origin || "";
    if (request.method === "OPTIONS") {
      response.writeHead(204, {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      });
      response.end();
      return;
    }
    try {
      const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
      const date = url.searchParams.get("date") || todayKst();
      if (request.method === "GET" && url.pathname === "/api/health") return json(response, 200, { ok: true, database: dbPath }, origin);
      if (request.method === "GET" && url.pathname === "/api/overview") return json(response, 200, overview(date, url.searchParams.get("curriculumDay")), origin);
      if (request.method === "GET" && url.pathname === "/api/profiles") return json(response, 200, { ok: true, profiles: profileManager() }, origin);
      if (request.method === "GET" && url.pathname === "/api/assessments") return json(response, 200, { ok: true, assessments: assessmentManager() }, origin);
      if (request.method === "GET" && url.pathname === "/api/foundation") return json(response, 200, { ok: true, foundation: foundationManager() }, origin);
      if (request.method === "GET" && url.pathname === "/api/practical") return json(response, 200, { ok: true, practical: practicalManager() }, origin);
      if (request.method === "GET" && url.pathname === "/api/foundation/questions") {
        const questions = foundationQuestions(
          String(url.searchParams.get("module") || ""),
          String(url.searchParams.get("set") || ""),
          String(url.searchParams.get("mode") || "full"),
        );
        return json(response, 200, { ok: true, ...questions }, origin);
      }
      if (request.method === "GET" && url.pathname.startsWith("/api/cards/") && url.pathname.endsWith("/answer")) {
        const id = decodeURIComponent(url.pathname.slice(11, -7));
        const card = cardAnswer(id, url.searchParams.get("facet"));
        return card ? json(response, 200, card, origin) : json(response, 404, { error: "카드를 찾을 수 없습니다." }, origin);
      }
      if (request.method === "POST" && url.pathname === "/api/check") {
        const body = await bodyJson(request);
        if (!body.id) return json(response, 400, { error: "카드 ID가 필요합니다." }, origin);
        const card = cardAnswer(String(body.id), body.facet || null, body.memorySkill || null);
        if (!card) return json(response, 404, { error: "카드를 찾을 수 없습니다." }, origin);
        const assessment = assessResponse(card.test, body);
        if (assessment.rating === "easy" && !card.memoryMature) {
          assessment.rating = "good";
          assessment.memoryLabel = "첫 성공 확인";
          assessment.reason = "한 번의 성공만으로 장기 숙달을 확정하지 않고 다음 학습일에 한 번 더 확인합니다.";
        }
        if (assessment.retryWithoutReveal) {
          const publicCard = {
            id: card.id, deck: card.deck, card_type: card.card_type, front: card.front,
            state: card.state, due: card.due, lapses: card.lapses,
            firstTestFacet: card.firstTestFacet, memorySkill: card.memorySkill,
            memoryMature: card.memoryMature,
          };
          return json(response, 200, { ok: true, retryRequired: true, card: publicCard, assessment }, origin);
        }
        return json(response, 200, { ok: true, card, assessment }, origin);
      }
      if (request.method === "POST" && url.pathname === "/api/profile") {
        const body = await bodyJson(request);
        const profiles = changeProfile({ action: "update", ...body });
        return json(response, 200, { ok: true, profile: profiles.active, profiles }, origin);
      }
      if (request.method === "POST" && url.pathname === "/api/profiles") {
        const profiles = changeProfile(await bodyJson(request));
        return json(response, 200, { ok: true, profiles, overview: overview(date) }, origin);
      }
      if (request.method === "POST" && url.pathname === "/api/backups") {
        const body = await bodyJson(request);
        const action = String(body.action || "create");
        if (action === "create") {
          const backup = createVerifiedBackup(dbPath, { reason: "manual" });
          return json(response, 200, { ok: true, backup, profiles: profileManager() }, origin);
        }
        if (action === "verify") {
          const source = path.join(path.dirname(dbPath), "backups", path.basename(String(body.filename || "")));
          return json(response, 200, { ok: true, backup: verifyBackupFile(source) }, origin);
        }
        if (action === "restore") {
          const restored = restoreVerifiedBackup(dbPath, body.filename);
          migrateLegacyProfile();
          return json(response, 200, { ok: true, restored, profiles: profileManager(), overview: overview(date) }, origin);
        }
        return json(response, 400, { error: "지원하지 않는 백업 작업입니다." }, origin);
      }
      if (request.method === "POST" && url.pathname === "/api/assessments") {
        const result = submitAssessment(await bodyJson(request));
        return json(response, 200, { ok: true, result, assessments: assessmentManager() }, origin);
      }
      if (request.method === "POST" && url.pathname === "/api/practical/learn") {
        const progress = learnPracticalExpression(await bodyJson(request));
        return json(response, 200, { ok: true, progress, practical: practicalManager() }, origin);
      }
      if (request.method === "POST" && url.pathname === "/api/practical/exams") {
        const result = submitPracticalExam(await bodyJson(request));
        return json(response, 200, { ok: true, result, practical: practicalManager() }, origin);
      }
      if (request.method === "POST" && url.pathname === "/api/foundation") {
        const result = submitFoundation(await bodyJson(request));
        return json(response, 200, { ok: true, result, foundation: foundationManager() }, origin);
      }
      if (request.method === "POST" && ["/api/teach", "/api/rate", "/api/relearn"].includes(url.pathname)) {
        const body = await bodyJson(request);
        if (!body.id) return json(response, 400, { error: "카드 ID가 필요합니다." }, origin);
        const actionDate = String(body.date || date);
        const curriculumDay = body.curriculumDay ? String(body.curriculumDay) : null;
        let result;
        if (url.pathname === "/api/teach") result = runScheduler(["teach", "--id", String(body.id), "--date", actionDate, ...(curriculumDay ? ["--curriculum-day", curriculumDay] : [])]);
        if (url.pathname === "/api/relearn") result = runScheduler([
          "relearn", "--id", String(body.id), "--date", actionDate,
          "--error-type", String(body.errorType || "recall"),
          ...(body.facet ? ["--facet", String(body.facet)] : []),
          ...(body.memorySkill ? ["--memory-skill", String(body.memorySkill)] : []),
        ]);
        if (url.pathname === "/api/rate") {
          const rating = String(body.rating || "").toLowerCase();
          if (!["again", "hard", "good", "easy"].includes(rating)) return json(response, 400, { error: "유효한 평가가 필요합니다." }, origin);
          result = runScheduler([
            "rate", "--id", String(body.id), "--rating", rating, "--date", actionDate,
            "--error-type", String(body.errorType || "recall"), "--skill", String(body.skill || "recall"),
            ...(body.facet ? ["--facet", String(body.facet)] : []),
            ...(body.memorySkill ? ["--memory-skill", String(body.memorySkill)] : []),
            "--hint-used", String(Boolean(body.hintUsed)),
            "--retry-used", String(Boolean(body.retryUsed)),
          ]);
        }
        return json(response, 200, { ok: true, result, overview: overview(actionDate, curriculumDay) }, origin);
      }
      return json(response, 404, { error: "요청한 기능을 찾을 수 없습니다." }, origin);
    } catch (error) {
      return json(response, 500, { error: error.stderr?.trim?.() || error.message || "서버 오류" }, origin);
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createServer().listen(port, host, () => console.log(`JP_N3_EDU API http://${host}:${port}`));
}
