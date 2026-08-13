import fs from "node:fs";
import path from "node:path";
import {
  addError,
  addReview,
  beginVocabularyFirstTests,
  bumpRevision,
  courseProgress,
  exportCompatibility,
  getCard,
  getMemoryState,
  getSettings,
  getVocabularyFacets,
  listCards,
  listDueMemoryStates,
  listMemoryStates,
  openDatabase,
  projectRoot,
  recentAccuracy,
  reconcileCourseCompletions,
  resolveLatestError,
  saveCard,
  saveMemoryState,
  setVocabularyFacetState,
  timestampKst,
  todayKst,
  validateDatabase,
  vocabularyFacetProgress,
  vocabularyFacetSummary,
  verifyCompatibility,
  withTransaction,
} from "../data/store.mjs";
import { buildDueSelection, isStudyDay, nextStudyDate } from "./policy.mjs";
import { dueDateKst, memoryRetrievability, reviewInstant, scheduleMemory } from "./fsrs-engine.mjs";

const runtimeRoot = path.resolve(process.env.NIHONGO_COACH_PROJECT_ROOT || projectRoot);

function parseArgs(argv) {
  const [command = "help", ...rest] = argv;
  const args = { command };
  for (let index = 0; index < rest.length; index++) {
    const token = rest[index];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2).replaceAll("-", "_");
    const next = rest[index + 1];
    if (next && !next.startsWith("--")) {
      args[key] = next;
      index++;
    } else {
      args[key] = true;
    }
  }
  return args;
}

function publicCard(card) {
  return {
    id: card.id,
    deck: card.deck,
    card_type: card.card_type,
    front: card.front,
    state: card.state,
    due: card.due,
    interval: card.interval,
    lapses: card.lapses,
    first_test_facet: card.first_test_facet || null,
    facet_progress: card.facet_progress || null,
    queue_kind: card.queue_kind || null,
    review_skill: card.review_skill || null,
    retrievability: Number.isFinite(card.retrievability) ? card.retrievability : null,
    memory_provisional: card.memory_provisional ?? null,
  };
}

function lessonCard(card) {
  return {
    ...publicCard(card),
    back: card.back,
    tags: card.tags,
    last_error_type: card.last_error_type,
    teaching_status: card.state === "new" ? "교습 전" : card.state === "learning" ? "첫 테스트 대기" : "복습",
  };
}

function selectionFor(db, date, requestedCurriculumDay = null) {
  const progress = courseProgress(db);
  const settings = getSettings(db);
  const accuracy = recentAccuracy(db, settings.adaptive_accuracy_window);
  const requested = requestedCurriculumDay ? Number(requestedCurriculumDay) : null;
  // 달력 날짜가 아니라 실제 완료 진도를 기준으로 한 일차만 연다.
  // 요청이 없더라도 다음 미완료 일차를 기본 경계로 사용해야
  // 밀린 학습에 3·4일차 신규 카드가 자동 누적되지 않는다.
  let curriculumDay = progress.next_session;
  if (requested && requested > progress.completed_sessions) {
    if (!Number.isInteger(requested) || requested !== progress.next_session) throw new Error(`선행 학습은 다음 순서인 ${progress.next_session}일차만 선택할 수 있습니다`);
    if (requested > progress.ready_through) throw new Error(`${requested}일차 교재는 아직 전체 검수를 마치지 않았습니다`);
    curriculumDay = requested;
  }
  const baseCards = listCards(db);
  const cardsById = new Map(baseCards.map((card) => [card.id, card]));
  const allMemoryStates = listMemoryStates(db);
  const memoryCardIds = new Set(allMemoryStates.map((memory) => memory.card_id));
  const dueAt = reviewInstant(date);
  const dueMemory = listDueMemoryStates(db, date)
    .map((memory) => ({ ...memory, retrievability: memoryRetrievability(memory, dueAt) }))
    .sort((left, right) => left.retrievability - right.retrievability || left.due_at.localeCompare(right.due_at));
  const selectedMemory = [];
  const selectedCardIds = new Set();
  for (const memory of dueMemory) {
    if (selectedCardIds.has(memory.card_id)) continue;
    const card = cardsById.get(memory.card_id);
    if (!card) continue;
    selectedCardIds.add(memory.card_id);
    selectedMemory.push({
      ...card,
      state: card.state === "relearning" ? "relearning" : "review",
      due: dueDateKst(memory.due_at),
      interval: memory.scheduled_days,
      lapses: memory.lapses,
      review_skill: memory.skill,
      retrievability: memory.retrievability,
      memory_provisional: memory.provisional,
    });
  }
  const policyCards = [
    ...baseCards.filter((card) => !["review", "relearning"].includes(card.state) || !memoryCardIds.has(card.id)),
    ...selectedMemory,
  ];
  const selection = buildDueSelection({
    cards: policyCards,
    settings,
    date,
    currentWeek: Math.ceil(curriculumDay / settings.sessions_per_week),
    accuracy,
    curriculumDay,
  });
  const pendingVocabularyFacets = [];
  const pendingVocabularyEntries = [];
  const testCards = [];
  for (const card of selection.testCards) {
    if (card.deck !== "vocabulary" || card.first_test_at) {
      testCards.push({ ...card, queue_kind: card.state === "relearning" ? "relearning" : "scheduled-review" });
      continue;
    }
    const facetProgress = vocabularyFacetProgress(db, card.id);
    pendingVocabularyFacets.push(facetProgress);
    pendingVocabularyEntries.push({ card, progress: facetProgress });
    if (facetProgress.current?.eligible) {
      testCards.push({
        ...card,
        first_test_facet: facetProgress.current.facet,
        facet_progress: facetProgress,
        queue_kind: "delayed-first-test",
      });
    }
  }
  const regularFirstTests = testCards.filter((card) => card.queue_kind === "delayed-first-test");
  const vocabularyTeachingRemaining = selection.studyCards.some((card) => card.deck === "vocabulary");
  if (!regularFirstTests.length && !vocabularyTeachingRemaining) {
    const closing = pendingVocabularyEntries
      .filter(({ progress: facetProgress }) => facetProgress.current?.status === "pending")
      .sort((left, right) => (right.progress.current.processedOtherWords / right.progress.current.requiredGap)
        - (left.progress.current.processedOtherWords / left.progress.current.requiredGap))
      .find(({ progress: facetProgress }) => facetProgress.current.processedOtherWords >= Math.ceil(
        facetProgress.current.requiredGap * settings.vocabulary_closing_gap_percent / 100,
      ));
    if (closing) {
      testCards.push({
        ...closing.card,
        first_test_facet: closing.progress.current.facet,
        facet_progress: closing.progress,
        queue_kind: "closing-first-test",
      });
    }
  }
  const firstTests = testCards.filter((card) => ["delayed-first-test", "closing-first-test"].includes(card.queue_kind));
  return {
    ...selection,
    reviews: testCards.filter((card) => card.queue_kind !== "delayed-first-test"),
    firstTests,
    testCards,
    pendingVocabularyFacets,
    facetSummary: vocabularyFacetSummary(db, curriculumDay),
    progress, settings, accuracy, curriculumDay,
  };
}

const ratingWeight = Object.freeze({ again: 0, hard: 1, good: 2, easy: 3, legacy: 2 });

function worseRating(left, right) {
  if (!left) return right;
  if (!right) return left;
  return ratingWeight[left] <= ratingWeight[right] ? left : right;
}

function assertVocabularyFacetRateable(db, card, facet, options = {}) {
  if (card.state === "new" || !card.taught_at) throw new Error(`${card.id}: teach를 완료한 뒤 첫 테스트를 진행해야 합니다`);
  if (!facet) throw new Error(`${card.id}: 읽기·뜻·표기 중 시험 유형이 필요합니다`);
  const progress = vocabularyFacetProgress(db, card.id);
  if (!progress.current) throw new Error(`${card.id}: 세 가지 첫 테스트를 이미 완료했습니다`);
  if (progress.current.facet !== facet) throw new Error(`${card.id}: 현재 시험은 ${progress.current.facet}이며 ${facet}을 먼저 평가할 수 없습니다`);
  const closingEligible = options.allowClosing
    && progress.current.status === "pending"
    && progress.current.processedOtherWords >= Math.ceil(progress.current.requiredGap * getSettings(db).vocabulary_closing_gap_percent / 100);
  if (!progress.current.eligible && !closingEligible) {
    throw new Error(`${card.id}: ${facet} 시험은 다른 단어 ${progress.current.requiredGap}개 중 ${progress.current.processedOtherWords}개를 처리했습니다`);
  }
  return progress;
}

function finishVocabularyFirstTests(db, card, rating, date) {
  card.state = "review";
  const settings = getSettings(db);
  const reviewedAt = reviewInstant(date);
  const memories = [];
  for (const facet of getVocabularyFacets(db, card.id)) {
    const initialRating = facet.attempts > 1 || ["again", "hard"].includes(facet.rating) ? "hard" : facet.rating || rating;
    const scheduled = scheduleMemory(null, initialRating, reviewedAt, settings, {
      memorySkill: facet.facet,
      responseMode: facet.facet === "reading" ? "reading-input" : facet.facet === "meaning" ? "meaning-input" : "production-input",
    });
    memories.push(saveMemoryState(db, {
      card_id: card.id,
      skill: facet.facet,
      ...scheduled.next,
      legacy_due: card.due,
    }));
  }
  card.interval = Math.min(...memories.map((memory) => memory.scheduled_days));
  if (rating === "again") card.ease = Math.max(1.3, card.ease - 0.2);
  if (rating === "hard") card.ease = Math.max(1.3, card.ease - 0.05);
  if (rating === "easy") card.ease = Math.min(3.5, card.ease + 0.15);
  card.due = memories.map((memory) => dueDateKst(memory.due_at)).sort()[0];
  card.last_review = date;
  card.first_test_at = date;
  card.reps += 1;
}

function memorySkillFromArgs(card, args, selected = null) {
  if (selected?.review_skill) return selected.review_skill;
  if (args.memory_skill) return String(args.memory_skill);
  if (card.deck !== "vocabulary") return "composite";
  const source = String(args.facet || args.skill || "");
  if (source.includes("reading")) return "reading";
  if (source.includes("meaning")) return "meaning";
  if (source.includes("production") || source.includes("form")) return "form";
  return "composite";
}

function applyFsrsRating(db, card, memory, rating, date, args = {}) {
  const reviewedAt = reviewInstant(date);
  const previous = memory ? { ...memory } : null;
  const scheduled = scheduleMemory(memory, rating, reviewedAt, getSettings(db), {
    memorySkill: memory?.skill || memorySkillFromArgs(card, args),
    responseMode: args.skill || "recall",
    hintUsed: String(args.hint_used || "false") === "true",
    retryUsed: String(args.retry_used || "false") === "true",
  });
  const saved = saveMemoryState(db, {
    ...(memory || {}),
    card_id: card.id,
    skill: memory?.skill || memorySkillFromArgs(card, args),
    ...scheduled.next,
    legacy_due: memory?.legacy_due || card.due,
  });
  const memories = listMemoryStates(db, card.id);
  card.state = scheduled.effectiveRating === "again" ? "relearning" : "review";
  card.interval = saved.scheduled_days;
  card.due = memories.map((item) => dueDateKst(item.due_at)).sort()[0] || saved.due_date;
  card.last_review = date;
  card.first_test_at ||= date;
  card.reps += 1;
  if (scheduled.effectiveRating === "again") {
    card.lapses += 1;
    card.last_error_type = args.error_type || card.last_error_type || "unspecified";
  }
  return { previous, next: saved, ...scheduled };
}

function syncExports(db) {
  exportCompatibility(db, { root: runtimeRoot });
  return verifyCompatibility(db, { root: runtimeRoot });
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const date = args.date || todayKst();
  const db = openDatabase({ dbPath: args.db });
  try {
    if (args.command === "help") {
      console.log("Commands: validate | due | stats | teach --id ID | relearn --id ID [--error-type TYPE] | rate --id ID --rating again|hard|good|easy [--error-type TYPE] | capture-error --front TEXT --back TEXT [--error-type TYPE] | import --file PATH (all date-aware commands accept --date YYYY-MM-DD)");
      return;
    }

    if (args.command === "validate") {
      const validation = validateDatabase(db);
      let exports = null;
      try {
        exports = verifyCompatibility(db, { root: runtimeRoot });
      } catch (error) {
        exports = { ok: false, error: error.message };
      }
      console.log(JSON.stringify({ ...validation, exports }, null, 2));
      return;
    }

    if (args.command === "due" || args.command === "stats") {
      const result = selectionFor(db, date, args.curriculum_day);
      const allToday = [...result.testCards, ...result.studyCards];
      const pendingFacetCards = result.pendingVocabularyFacets.filter((progress) => !progress.complete).length;
      const output = {
        date,
        study_day: result.study_day,
        curriculum_week: result.progress.current_week,
        curriculum_session: result.progress.next_session,
        completed_sessions: result.progress.completed_sessions,
        total_sessions: result.progress.total_sessions,
        ready_through: result.progress.ready_through,
        active_curriculum_day: result.curriculumDay,
        day_status: result.progress.current_day_status,
        review_count: result.reviews.length,
        first_test_count: result.firstTests.length,
        study_count: result.studyCards.length,
        actionable_actions: allToday.length,
        total_actions: allToday.length + pendingFacetCards,
        pending_facet_cards: pendingFacetCards,
        vocabulary_facets: result.facetSummary,
        adaptive_load: result.adaptive,
        recent_accuracy: result.accuracy,
        by_deck: Object.fromEntries(["vocabulary", "kanji", "grammar", "line_error"].map((deck) => [deck, allToday.filter((card) => card.deck === deck).length])),
      };
      if (args.command === "due") {
        output.test_cards = result.testCards.map(publicCard);
        output.study_cards = result.studyCards.map(lessonCard);
        output.sequence = ["만기 복습", "신규 교습", "분산 읽기", "분산 뜻", "분산 표기", "오답 재학습", "재시험"];
      }
      console.log(JSON.stringify(output, null, 2));
      return;
    }

    if (!isStudyDay(date)) throw new Error("이 프로젝트의 학습·평가는 토·일요일에 실행하지 않습니다");

    if (args.command === "teach") {
      if (!args.id) throw new Error("teach requires --id");
      const selected = selectionFor(db, date, args.curriculum_day).studyCards;
      if (!selected.some((card) => card.id === args.id)) throw new Error(`${args.id}: 오늘의 신규 교습 목록에 배정되지 않았습니다`);
      let result;
      withTransaction(db, () => {
        const card = getCard(db, args.id);
        if (!card) throw new Error(`Unknown card: ${args.id}`);
        if (card.state !== "new") throw new Error(`${card.id}: teach is only allowed for new cards`);
        card.state = "learning";
        card.due = date;
        card.taught_at = date;
        saveCard(db, card);
        const teachReviewId = addReview(db, { event: "teach", date, card_id: card.id, payload: { previous_state: "new", next_state: "learning" } });
        if (card.deck === "vocabulary") beginVocabularyFirstTests(db, card.id, teachReviewId);
        bumpRevision(db);
        result = lessonCard(card);
      });
      const exports = syncExports(db);
      console.log(JSON.stringify({ ok: true, event: "teach", card: result, next: result.deck === "vocabulary" ? "다른 단어를 학습하며 읽기·뜻·표기 분산 테스트 대기" : "힌트 연습 후 정답을 가리고 첫 테스트", exports }, null, 2));
      return;
    }

    if (args.command === "relearn") {
      if (!args.id) throw new Error("relearn requires --id");
      let result;
      withTransaction(db, () => {
        const card = getCard(db, args.id);
        if (!card) throw new Error(`Unknown card: ${args.id}`);
        if (card.state !== "relearning") throw new Error(`${card.id}: relearn requires a card in relearning state`);
        if (card.due > date && card.last_review !== date) throw new Error(`${card.id}: 아직 재학습 차례가 아닙니다 (due ${card.due})`);
        card.last_error_type = args.error_type || card.last_error_type || "unspecified";
        const firstFacetCycle = card.deck === "vocabulary" && !card.first_test_at;
        const facet = args.facet || card.last_error_type;
        const relearnReviewId = addReview(db, {
          event: "relearn", date, card_id: card.id, error_type: card.last_error_type,
          memory_skill: firstFacetCycle ? facet : args.memory_skill || null,
          payload: firstFacetCycle ? { facet } : { memory_skill: args.memory_skill || null },
        });
        if (firstFacetCycle) {
          const progress = vocabularyFacetProgress(db, card.id);
          if (!progress.current || progress.current.status !== "relearning" || progress.current.facet !== facet) {
            throw new Error(`${card.id}: 재학습할 시험 유형이 현재 오답 유형과 일치하지 않습니다`);
          }
          const deferred = progress.current.attempts >= getSettings(db).same_day_retry_limit;
          setVocabularyFacetState(db, card.id, facet, {
            status: "pending",
            anchorReviewId: relearnReviewId,
            requiredGap: getSettings(db).same_session_retry_gap,
          });
          card.state = "learning";
          card.due = deferred ? nextStudyDate(date, 1) : date;
        }
        saveCard(db, card);
        bumpRevision(db);
        result = lessonCard(card);
      });
      const exports = syncExports(db);
      console.log(JSON.stringify({
        ok: true,
        event: "relearn",
        card: result,
        next: `오류 유형 ${result.last_error_type || args.error_type || "unspecified"}을 재교습하고 ${getSettings(db).same_session_retry_gap}개 뒤 재시험`,
        exports,
      }, null, 2));
      return;
    }

    if (args.command === "rate") {
      if (!args.id || !args.rating) throw new Error("rate requires --id and --rating");
      const rating = String(args.rating).toLowerCase();
      let change;
      withTransaction(db, () => {
        const card = getCard(db, args.id);
        if (!card) throw new Error(`Unknown card: ${args.id}`);
        const firstFacetCycle = card.deck === "vocabulary" && !card.first_test_at;
        if (firstFacetCycle) {
          const facet = String(args.facet || args.skill || "").replace(/-input$/u, "").replace("production", "form");
          const selected = selectionFor(db, date, args.curriculum_day).testCards.find((item) => item.id === card.id && item.first_test_facet === facet);
          const before = assertVocabularyFacetRateable(db, card, facet, { allowClosing: selected?.queue_kind === "closing-first-test" });
          const currentFacet = before.current;
          const guardedRating = rating === "easy" ? "good" : rating;
          const facetRating = worseRating(currentFacet.rating, guardedRating);
          const facetReviewId = addReview(db, {
            event: "facet_review", date, card_id: card.id, rating: guardedRating, error_type: facet,
            memory_skill: facet,
            response_confidence: String(args.skill || "").includes("choice") ? "recognition" : "recall",
            payload: {
              facet, requested_rating: rating, processed_other_words: currentFacet.processedOtherWords,
              required_gap: currentFacet.requiredGap,
            },
          });
          if (rating === "again") {
            card.state = "relearning";
            card.due = nextStudyDate(date, 1);
            card.last_review = date;
            card.last_error_type = facet;
            card.lapses += 1;
            setVocabularyFacetState(db, card.id, facet, {
              status: "relearning", rating: facetRating, attempts: currentFacet.attempts + 1,
            });
            const errorId = addError(db, { card_id: card.id, review_id: facetReviewId, error_type: facet, identified_at: timestampKst() });
            change = { previous: { state: "learning", facet }, next: { state: "relearning", facet }, facet, error_id: errorId };
          } else {
            setVocabularyFacetState(db, card.id, facet, {
              status: "passed", rating: facetRating, attempts: currentFacet.attempts + 1, passedAt: date,
            });
            const progress = vocabularyFacetProgress(db, card.id);
            if (progress.complete) {
              const aggregateRating = getVocabularyFacets(db, card.id).reduce((worst, item) => worseRating(worst, item.rating), null) || rating;
              const previous = { state: card.state, interval: card.interval, ease: card.ease, due: card.due };
              finishVocabularyFirstTests(db, card, aggregateRating, date);
              addReview(db, {
                event: "review", date, card_id: card.id, rating: aggregateRating,
                previous, next: { state: card.state, interval: card.interval, ease: card.ease, due: card.due },
                scheduler: "fsrs-bootstrap",
                payload: { skill: "vocabulary-three-facet", facets: getVocabularyFacets(db, card.id) },
              });
              resolveLatestError(db, card.id);
              change = { previous, next: { state: card.state, interval: card.interval, ease: card.ease, due: card.due }, facet, first_test_complete: true, aggregate_rating: aggregateRating };
            } else {
              const nextFacet = progress.current;
              setVocabularyFacetState(db, card.id, nextFacet.facet, { status: "pending", anchorReviewId: facetReviewId });
              card.state = "learning";
              card.due = date;
              change = { previous: { state: "learning", facet }, next: { state: "learning", facet: nextFacet.facet }, facet, first_test_complete: false };
            }
          }
          saveCard(db, card);
          reconcileCourseCompletions(db, { mode: "웹앱" });
          bumpRevision(db);
          return;
        }
        const scheduledSelection = selectionFor(db, date, args.curriculum_day).testCards
          .find((item) => item.id === card.id && !item.first_test_facet);
        if (!scheduledSelection) throw new Error(`${card.id}: 오늘 평가 대상으로 배정되지 않았습니다`);
        const memorySkill = memorySkillFromArgs(card, args, scheduledSelection);
        const memory = getMemoryState(db, card.id, memorySkill);
        const previousState = card.state;
        if (rating === "again") card.last_error_type = args.error_type || "unspecified";
        const eventErrorType = rating === "again" || previousState === "relearning" ? card.last_error_type || null : null;
        change = applyFsrsRating(db, card, memory, rating, date, { ...args, memory_skill: memorySkill });
        saveCard(db, card);
        const reviewId = addReview(db, {
          event: "review", date, card_id: card.id, rating: change.effectiveRating,
          error_type: eventErrorType, previous: change.previous, next: change.next,
          memory_skill: memorySkill, scheduler: "fsrs",
          response_confidence: String(args.skill || "").includes("choice") ? "recognition" : "recall",
          payload: {
            skill: args.skill || null, memory_skill: memorySkill, requested_rating: rating,
            effective_rating: change.effectiveRating, cap_reason: change.capReason,
            provisional: change.provisional, fsrs_log: change.log,
            hint_used: String(args.hint_used || "false") === "true",
            retry_used: String(args.retry_used || "false") === "true",
          },
        });
        if (change.effectiveRating === "again") {
          addError(db, { card_id: card.id, review_id: reviewId, error_type: eventErrorType || "unspecified", identified_at: timestampKst() });
        } else if (previousState === "relearning") {
          resolveLatestError(db, card.id);
        }
        reconcileCourseCompletions(db, { mode: "웹앱" });
        bumpRevision(db);
      });
      const exports = syncExports(db);
      console.log(JSON.stringify({ ok: true, id: args.id, rating, effective_rating: change.effectiveRating || rating, ...change, exports }, null, 2));
      return;
    }

    if (args.command === "capture-error") {
      if (!args.front || !args.back) throw new Error("capture-error requires --front and --back");
      let card;
      withTransaction(db, () => {
        const suffix = String(db.prepare("SELECT COUNT(*) AS count FROM cards WHERE id LIKE ?").get(`line-error-${date.replaceAll("-", "")}-%`).count + 1).padStart(3, "0");
        card = {
          id: `line-error-${date.replaceAll("-", "")}-${suffix}`,
          deck: "line_error",
          card_type: "error",
          front: args.front,
          back: args.back,
          tags: ["line_error", args.error_type || "unspecified", "actual"],
          state: "review",
          interval: 1,
          ease: 2.3,
          due: nextStudyDate(date, 1),
          reps: 1,
          lapses: 1,
          last_review: date,
          taught_at: date,
          first_test_at: date,
          last_error_type: args.error_type || "unspecified",
          created: date,
          suspended: false,
          source: "actual-line-error",
        };
        saveCard(db, card);
        const reviewId = addReview(db, { event: "capture_error", date, card_id: card.id, rating: "again", error_type: card.last_error_type });
        addError(db, { card_id: card.id, review_id: reviewId, error_type: card.last_error_type, identified_at: timestampKst() });
        bumpRevision(db);
      });
      const exports = syncExports(db);
      console.log(JSON.stringify({ ok: true, event: "capture_error", card: lessonCard(card), exports }, null, 2));
      return;
    }

    if (args.command === "import") {
      if (!args.file) throw new Error("import requires --file PATH");
      const payload = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), args.file), "utf8"));
      if (!Array.isArray(payload)) throw new Error("Import payload must be a JSON array");
      const added = [];
      withTransaction(db, () => {
        for (const item of payload) {
          if (!item.id || getCard(db, item.id)) throw new Error(`Missing or duplicate id: ${item.id}`);
          const card = {
            id: item.id,
            deck: item.deck,
            card_type: item.card_type,
            front: item.front,
            back: item.back,
            tags: Array.isArray(item.tags) ? item.tags : [],
            state: "new",
            interval: 0,
            ease: 2.5,
            due: item.due || date,
            reps: 0,
            lapses: 0,
            last_review: null,
            taught_at: null,
            first_test_at: null,
            last_error_type: null,
            created: date,
            suspended: false,
            source: "manual-import",
          };
          saveCard(db, card);
          added.push(card.id);
        }
        addReview(db, { event: "import", date, payload: { ids: added } });
        bumpRevision(db);
      });
      const exports = syncExports(db);
      console.log(JSON.stringify({ ok: true, added_count: added.length, ids: added, exports }, null, 2));
      return;
    }

    throw new Error(`Unknown command: ${args.command}`);
  } finally {
    db.close();
  }
}

try {
  main();
} catch (error) {
  console.error(error.stack || String(error));
  process.exitCode = 1;
}
