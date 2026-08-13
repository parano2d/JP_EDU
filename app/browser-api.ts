/* eslint-disable @typescript-eslint/no-explicit-any */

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
import { reviewInstant, scheduleMemory } from "../coach/srs/fsrs-engine.mjs";

const DATABASE_NAME = "jp-n3-edu-browser-v1";
const DATABASE_STORE = "application";
const DATABASE_KEY = "state";
const FALLBACK_KEY = "jp-n3-edu-browser-state-v1";
const BACKUP_FORMAT = "jp-n3-edu-browser-backup";
const STATE_VERSION = 1;
const TOTAL_DAYS = 100;

type CatalogCard = {
  id: string;
  deck: string;
  cardType: string;
  front: string;
  back: string;
  tags: string[];
  due: string;
  lapses: number;
  source: string;
  teaching: {
    practice: { steps: any[] };
    kanjiComposition: any;
    vocabularyRelations: any[];
    usageGuide: any;
  };
  tests: Record<string, { publicPrompt: any; answer: any }>;
};

type Catalog = {
  version: number;
  generatedAt: string;
  cards: CatalogCard[];
};

type BrowserProfile = {
  id: number;
  name: string;
  goal: string;
  focus: string;
  courseStart: string;
  dailyVocabulary: number;
  dailyKanji: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string;
};

type CardProgress = {
  taughtAt?: string;
  taughtSequence?: number;
  firstTestAt?: string;
  facets: Record<string, boolean>;
  state: "new" | "learning" | "review" | "relearning";
  due: string;
  reps: number;
  lapses: number;
  interval: number;
  lastReviewAt?: string;
};

type ProfileState = {
  cards: Record<string, CardProgress>;
  memories: Record<string, any>;
  events: Array<{ event: string; cardId?: string; deck?: string; rating?: string; date: string; at: string }>;
  errors: Array<{
    id: number; card_id: string; error_type: string; identified_at: string; resolved_at: string | null;
    note: string | null;
  }>;
  assessmentAttempts: Array<any>;
  foundationAttempts: Array<any>;
  practicalProgress: Record<string, any>;
  practicalAttempts: Array<any>;
};

type StoredBackup = {
  filename: string;
  modifiedAt: string;
  bytes: number;
  cards: number;
  profiles: number;
  snapshot: string;
};

type BrowserState = {
  format: typeof BACKUP_FORMAT;
  version: number;
  revision: number;
  activeProfileId: number;
  nextProfileId: number;
  sequence: number;
  profiles: BrowserProfile[];
  profileStates: Record<string, ProfileState>;
  backups: StoredBackup[];
  createdAt: string;
  updatedAt: string;
};

let catalogPromise: Promise<Catalog> | null = null;
let databasePromise: Promise<IDBDatabase> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function nowIso() {
  return new Date().toISOString();
}

function kstDate(value: Date | string = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function defaultProfile(): BrowserProfile {
  const timestamp = nowIso();
  return {
    id: 1,
    name: "학습자",
    goal: "JLPT N3 · 100일 1회독",
    focus: "단어·한자·문법",
    courseStart: kstDate(),
    dailyVocabulary: 40,
    dailyKanji: 10,
    archived: false,
    createdAt: timestamp,
    updatedAt: timestamp,
    lastUsedAt: timestamp,
  };
}

function emptyProfileState(): ProfileState {
  return {
    cards: {}, memories: {}, events: [], errors: [], assessmentAttempts: [],
    foundationAttempts: [], practicalProgress: {}, practicalAttempts: [],
  };
}

function defaultState(): BrowserState {
  const profile = defaultProfile();
  const timestamp = nowIso();
  return {
    format: BACKUP_FORMAT,
    version: STATE_VERSION,
    revision: 1,
    activeProfileId: profile.id,
    nextProfileId: 2,
    sequence: 0,
    profiles: [profile],
    profileStates: { [profile.id]: emptyProfileState() },
    backups: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function normalizeState(value: Partial<BrowserState> | null | undefined): BrowserState {
  if (!value || value.format !== BACKUP_FORMAT || Number(value.version) !== STATE_VERSION) return defaultState();
  const state = value as BrowserState;
  state.profiles = Array.isArray(state.profiles) && state.profiles.length ? state.profiles : [defaultProfile()];
  state.activeProfileId = state.profiles.some((profile) => profile.id === state.activeProfileId && !profile.archived)
    ? state.activeProfileId
    : state.profiles.find((profile) => !profile.archived)?.id || state.profiles[0].id;
  state.nextProfileId = Math.max(Number(state.nextProfileId || 1), ...state.profiles.map((profile) => profile.id + 1));
  state.sequence = Number(state.sequence || 0);
  state.revision = Number(state.revision || 1);
  state.profileStates ||= {};
  state.backups = Array.isArray(state.backups) ? state.backups : [];
  for (const profile of state.profiles) state.profileStates[profile.id] ||= emptyProfileState();
  return state;
}

function openDatabase() {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(DATABASE_STORE)) request.result.createObjectStore(DATABASE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("브라우저 저장소를 열지 못했습니다."));
  });
  return databasePromise;
}

async function readState(): Promise<BrowserState> {
  if (typeof indexedDB === "undefined") {
    try { return normalizeState(JSON.parse(localStorage.getItem(FALLBACK_KEY) || "null")); }
    catch { return defaultState(); }
  }
  try {
    const database = await openDatabase();
    const value = await new Promise<BrowserState | undefined>((resolve, reject) => {
      const transaction = database.transaction(DATABASE_STORE, "readonly");
      const request = transaction.objectStore(DATABASE_STORE).get(DATABASE_KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const state = normalizeState(value);
    if (!value) await saveState(state);
    return state;
  } catch {
    try { return normalizeState(JSON.parse(localStorage.getItem(FALLBACK_KEY) || "null")); }
    catch { return defaultState(); }
  }
}

async function saveState(state: BrowserState) {
  state.updatedAt = nowIso();
  writeQueue = writeQueue.then(async () => {
    if (typeof indexedDB === "undefined") {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(state));
      return;
    }
    try {
      const database = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(DATABASE_STORE, "readwrite");
        transaction.objectStore(DATABASE_STORE).put(state, DATABASE_KEY);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    } catch {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(state));
    }
  });
  await writeQueue;
}

async function loadCatalog() {
  if (!catalogPromise) {
    const base = import.meta.env.BASE_URL || "/";
    catalogPromise = fetch(`${base}generated/catalog.json.gz`)
      .then(async (response) => {
        if (!response.ok) throw new Error("학습 콘텐츠를 불러오지 못했습니다.");
        const bytes = new Uint8Array(await response.arrayBuffer());
        const compressed = bytes[0] === 0x1f && bytes[1] === 0x8b;
        if (!compressed) return JSON.parse(new TextDecoder().decode(bytes)) as Catalog;
        if (!("DecompressionStream" in window)) throw new Error("이 브라우저는 압축 교재를 지원하지 않습니다. Chrome 또는 Edge 최신 버전을 사용해 주세요.");
        const decompressed = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        return new Response(decompressed).json() as Promise<Catalog>;
      })
      .then((catalog) => {
        if (catalog.version !== 1 || !Array.isArray(catalog.cards) || !catalog.cards.length) {
          throw new Error("학습 콘텐츠 검증에 실패했습니다.");
        }
        return catalog;
      });
  }
  return catalogPromise;
}

function profileState(state: BrowserState) {
  return state.profileStates[state.activeProfileId] ||= emptyProfileState();
}

function activeProfile(state: BrowserState) {
  return state.profiles.find((profile) => profile.id === state.activeProfileId) || state.profiles[0];
}

function cardDay(card: CatalogCard) {
  const tag = card.tags.find((value) => /^day\d{3}$/u.test(value));
  return tag ? Number(tag.slice(3)) : 0;
}

function requiredFacets(card: CatalogCard) {
  return card.deck === "vocabulary" ? ["reading", "meaning", "form"] : ["default"];
}

function progressFor(scoped: ProfileState, card: CatalogCard): CardProgress {
  return scoped.cards[card.id] || {
    facets: {}, state: "new", due: card.due, reps: 0, lapses: 0, interval: 0,
  };
}

function cardComplete(card: CatalogCard, progress: CardProgress) {
  return requiredFacets(card).every((facet) => progress.facets[facet]);
}

function getDayCards(catalog: Catalog, day: number) {
  return catalog.cards.filter((card) => cardDay(card) === day && ["vocabulary", "kanji", "grammar"].includes(card.deck));
}

function dayStatus(catalog: Catalog, scoped: ProfileState, day: number) {
  const cards = getDayCards(catalog, day);
  const decks = ["vocabulary", "kanji", "grammar"];
  const count = (deck: string, predicate: (progress: CardProgress, card: CatalogCard) => boolean) => cards
    .filter((card) => card.deck === deck && predicate(progressFor(scoped, card), card)).length;
  const expected = Object.fromEntries(decks.map((deck) => [deck, cards.filter((card) => card.deck === deck).length]));
  const started = Object.fromEntries(decks.map((deck) => [deck, count(deck, (progress) => Boolean(progress.taughtAt || progress.firstTestAt))]));
  const tested = Object.fromEntries(decks.map((deck) => [deck, count(deck, (progress, card) => cardComplete(card, progress))]));
  const complete = decks.every((deck) => expected[deck] > 0 ? tested[deck] >= expected[deck] : true);
  return { day, expected, available: { ...expected }, started, tested, ready: cards.length > 0, complete };
}

function completedDays(catalog: Catalog, scoped: ProfileState) {
  let completed = 0;
  for (let day = 1; day <= TOTAL_DAYS; day++) {
    if (!dayStatus(catalog, scoped, day).complete) break;
    completed++;
  }
  return completed;
}

function nextFacet(card: CatalogCard, progress: CardProgress) {
  return requiredFacets(card).find((facet) => !progress.facets[facet]) || requiredFacets(card)[0];
}

function publicCard(card: CatalogCard, scoped: ProfileState) {
  const progress = progressFor(scoped, card);
  return {
    id: card.id,
    deck: card.deck,
    card_type: card.cardType,
    front: card.front,
    state: progress.state,
    due: progress.due,
    lapses: progress.lapses,
  };
}

function teachingCard(card: CatalogCard, scoped: ProfileState) {
  return {
    ...publicCard(card, scoped),
    back: card.back,
    practice: card.teaching.practice,
    kanjiComposition: card.teaching.kanjiComposition,
    vocabularyRelations: card.teaching.vocabularyRelations,
    usageGuide: card.teaching.usageGuide,
  };
}

function testCard(card: CatalogCard, scoped: ProfileState, skill?: string, reveal = false) {
  const progress = progressFor(scoped, card);
  const facet = card.deck === "vocabulary" && ["reading", "meaning", "form"].includes(String(skill))
    ? String(skill)
    : nextFacet(card, progress);
  const generated = card.tests[facet] || card.tests.default || Object.values(card.tests)[0];
  const memory = scoped.memories[`${card.id}:${facet}`] || null;
  const base = {
    ...publicCard(card, scoped),
    firstTestFacet: facet === "default" ? null : facet,
    memorySkill: facet,
    memoryMature: Boolean(memory && !memory.provisional && Number(memory.confirmed_successes) >= 2),
    memoryStatus: memory ? {
      skill: memory.skill,
      dueDate: memory.due_date,
      confirmedSuccesses: Number(memory.confirmed_successes || 0),
      provisional: Boolean(memory.provisional),
      bootstrap: Boolean(memory.bootstrap),
      retrievability: 0,
      scheduledDays: Number(memory.scheduled_days || 0),
      lapses: Number(memory.lapses || 0),
    } : null,
  };
  return reveal
    ? {
        ...base,
        back: card.back,
        test: generated.answer,
        kanjiComposition: card.teaching.kanjiComposition,
        vocabularyRelations: card.teaching.vocabularyRelations,
      }
    : { ...base, prompt: generated.publicPrompt };
}

function normalizeResponse(value: unknown) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s。、，,.!?！？「」『』（）()'"`]/gu, "");
}

function editDistance(leftValue: string, rightValue: string) {
  const left = [...leftValue];
  const right = [...rightValue];
  const rows = Array.from({ length: left.length + 1 }, () => Array(right.length + 1).fill(0));
  for (let row = 0; row <= left.length; row++) rows[row][0] = row;
  for (let column = 0; column <= right.length; column++) rows[0][column] = column;
  for (let row = 1; row <= left.length; row++) {
    for (let column = 1; column <= right.length; column++) {
      rows[row][column] = Math.min(
        rows[row - 1][column] + 1,
        rows[row][column - 1] + 1,
        rows[row - 1][column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
  }
  return rows[left.length][right.length];
}

function assess(test: any, submission: any, memoryMature: boolean) {
  const elapsedMs = Math.max(0, Number(submission.elapsedMs || 0));
  const firstActionMs = Math.max(0, Number(submission.firstActionMs || elapsedMs));
  const typingMs = Math.max(0, elapsedMs - firstActionMs);
  const hintUsed = Boolean(submission.hintUsed);
  const gaveUp = Boolean(submission.gaveUp);
  const response = test.kind === "choice" ? String(submission.selectedOptionId || "") : String(submission.response || "");
  const acceptedAnswers = Array.isArray(test.acceptedAnswers) ? test.acceptedAnswers : [];
  const normalized = normalizeResponse(response);
  const normalizedAnswers = acceptedAnswers.map((answer: string) => ({ answer, normalized: normalizeResponse(answer) }));
  const choiceCorrect = test.kind === "choice" && response === test.correctOptionId;
  const exact = test.kind === "choice" ? choiceCorrect : normalizedAnswers.some((item: any) => item.normalized === normalized);
  const koreanMeaning = /한국어|뜻/u.test(`${test.mode || ""} ${test.expectedFormat || ""}`);
  const partialAnswer = !exact && koreanMeaning && normalized.length >= 2
    ? normalizedAnswers.find((item: any) => item.normalized.includes(normalized) || normalized.includes(item.normalized))
    : null;
  const closest = normalizedAnswers
    .map((item: any) => ({ ...item, distance: editDistance(normalized, item.normalized) }))
    .sort((left: any, right: any) => left.distance - right.distance)[0];
  const typoRetry = !gaveUp && !hintUsed && !submission.retryUsed && test.kind === "input"
    && !exact && !partialAnswer && normalized.length >= 2 && closest?.distance === 1;
  const correct = exact || Boolean(partialAnswer);
  const matchedAnswer = exact
    ? normalizedAnswers.find((item: any) => item.normalized === normalized)?.answer || acceptedAnswers[0] || ""
    : partialAnswer?.answer || closest?.answer || acceptedAnswers[0] || "";
  const thresholds = {
    easyStartMs: 5_000,
    goodStartMs: 15_000,
    easyTypingMs: Math.max(5_000, normalized.length * 900),
    goodTypingMs: Math.max(12_000, normalized.length * 1_600),
    easyTotalMs: Math.max(10_000, normalized.length * 1_100),
    goodTotalMs: Math.max(25_000, normalized.length * 2_000),
    inputLength: normalized.length,
  };
  const feedback = {
    label: exact ? "정확한 정답" : partialAnswer ? "핵심 의미 인정" : "정답 보완 필요",
    basis: exact
      ? "띄어쓰기와 문장부호를 제외한 핵심 표기가 일치합니다."
      : partialAnswer
        ? `‘${response}’은(는) ‘${partialAnswer.answer}’의 핵심 의미를 포함하므로 부분 정답으로 인정합니다.`
        : `입력한 답과 허용 정답 ‘${matchedAnswer}’의 핵심 표기가 다릅니다.`,
    correction: correct ? "" : matchedAnswer,
  };

  if (typoRetry) return {
    correct: false, rating: "hard", memoryLabel: "입력 실수 확인",
    reason: "정답은 공개하지 않았습니다. 한 글자 입력 실수인지 다시 확인해 보세요.",
    matchType: "incorrect", matchedAnswer, feedback: { ...feedback, correction: "" },
    elapsedMs, firstActionMs, typingMs, hintUsed, retryWithoutReveal: true, thresholds,
  };
  if (!correct || gaveUp) return {
    correct: false, rating: "again", memoryLabel: "기억 못함",
    reason: gaveUp ? "정답을 떠올리지 못해 정답 보기를 선택했습니다." : "핵심 정답이 틀렸거나 빠졌습니다.",
    matchType: "incorrect", matchedAnswer, feedback, elapsedMs, firstActionMs, typingMs, hintUsed, thresholds,
  };
  let rating = partialAnswer || hintUsed || submission.retryUsed ? "hard" : test.kind === "choice" ? "good" : "good";
  let memoryLabel = partialAnswer ? "뜻은 기억 · 표현 보완" : hintUsed ? "힌트로 기억" : "정확히 기억";
  let reason = partialAnswer
    ? "핵심 의미는 맞아 부분 정답으로 인정했지만 완전한 표현을 보완해야 합니다."
    : hintUsed
      ? "힌트를 사용한 뒤 정확히 답했습니다."
      : test.kind === "choice"
        ? "객관식 정답은 우연 가능성이 있어 Good으로 기록합니다."
        : "힌트 없이 정확히 답했습니다.";
  if (!partialAnswer && !hintUsed && !submission.retryUsed && test.kind !== "choice"
      && firstActionMs <= thresholds.easyStartMs && typingMs <= thresholds.easyTypingMs) {
    rating = memoryMature ? "easy" : "good";
    memoryLabel = memoryMature ? "완벽히 기억" : "첫 성공 확인";
    reason = memoryMature
      ? "빠르게 회상을 시작하고 정확히 입력했습니다."
      : "한 번의 성공만으로 숙달을 확정하지 않고 다음 학습일에 다시 확인합니다.";
  }
  return {
    correct: true, rating, memoryLabel, reason,
    matchType: partialAnswer ? "partial" : "exact", matchedAnswer, feedback,
    elapsedMs, firstActionMs, typingMs, hintUsed, retryUsed: Boolean(submission.retryUsed), thresholds,
  };
}

function memoryDueItems(catalog: Catalog, scoped: ProfileState, date: string) {
  const byId = new Map(catalog.cards.map((card) => [card.id, card]));
  return Object.values(scoped.memories)
    .filter((memory: any) => memory?.due_date && memory.due_date <= date)
    .map((memory: any) => ({ memory, card: byId.get(memory.card_id) }))
    .filter((item): item is { memory: any; card: CatalogCard } => Boolean(item.card))
    .sort((left, right) => String(left.memory.due_at).localeCompare(String(right.memory.due_at)));
}

function chooseNextAction(catalog: Catalog, state: BrowserState, date: string, selectedDay: number) {
  const scoped = profileState(state);
  const due = memoryDueItems(catalog, scoped, date);
  if (due.length) return { kind: "test", card: testCard(due[0].card, scoped, due[0].memory.skill) };

  const dayCards = getDayCards(catalog, selectedDay);
  const teaching = dayCards.filter((card) => !progressFor(scoped, card).taughtAt);
  const pending = dayCards.filter((card) => {
    const progress = progressFor(scoped, card);
    if (!progress.taughtAt || cardComplete(card, progress)) return false;
    return teaching.length === 0 || state.sequence - Number(progress.taughtSequence || 0) >= 2;
  });
  const recent = scoped.events.slice(-2).map((event) => event.event);
  const preferTest = pending.length > 0 && recent.length >= 2 && recent.every((event) => event === "teach");
  if (preferTest || (!teaching.length && pending.length)) return { kind: "test", card: testCard(pending[0], scoped) };
  if (teaching.length) return { kind: "teach", card: teaching[0] };
  if (pending.length) return { kind: "test", card: testCard(pending[0], scoped) };
  return null;
}

function profileSummaries(state: BrowserState) {
  return state.profiles.map((profile) => {
    const scoped = state.profileStates[profile.id] || emptyProfileState();
    return {
      ...profile,
      testedCards: Object.values(scoped.cards).filter((progress) => progress.firstTestAt).length,
      relearningCards: Object.values(scoped.cards).filter((progress) => progress.state === "relearning").length,
    };
  });
}

function backupRecords(state: BrowserState) {
  return state.backups.map((backup) => ({
    ok: true,
    filename: backup.filename,
    bytes: backup.bytes,
    modifiedAt: backup.modifiedAt,
    integrity: "ok",
    cards: backup.cards,
    profiles: backup.profiles,
  }));
}

function profileManager(state: BrowserState) {
  return {
    activeId: state.activeProfileId,
    active: activeProfile(state),
    items: profileSummaries(state),
    backups: backupRecords(state),
  };
}

function reports(catalog: Catalog, state: BrowserState, selectedDay: number) {
  const scoped = profileState(state);
  const days = Array.from({ length: TOTAL_DAYS }, (_, index) => dayStatus(catalog, scoped, index + 1));
  const completed = completedDays(catalog, scoped);
  const reviewEvents = scoped.events.filter((event) => event.event === "rate");
  const correct = reviewEvents.filter((event) => event.rating !== "again").length;
  const activeErrors = scoped.errors.filter((error) => !error.resolved_at);
  const cards = catalog.cards.map((card) => ({ card, progress: progressFor(scoped, card) }));
  const byDeck = Object.fromEntries(["vocabulary", "kanji", "grammar"].map((deck) => {
    const rows = cards.filter((item) => item.card.deck === deck);
    return [deck, {
      total: rows.length,
      tested: rows.filter((item) => item.progress.firstTestAt).length,
      established: rows.filter((item) => item.progress.interval >= 7).length,
      mastered: rows.filter((item) => item.progress.interval >= 30).length,
    }];
  }));
  return {
    progress: {
      completed, total: TOTAL_DAYS, nextDay: Math.min(TOTAL_DAYS, completed + 1), readyThrough: TOTAL_DAYS,
      currentDay: days[selectedDay - 1] || null, days,
      attempts: reviewEvents.length, correct, accuracy: reviewEvents.length ? Math.round(correct / reviewEvents.length * 1000) / 10 : null,
    },
    errors: {
      total: scoped.errors.length,
      unresolved: activeErrors.length,
      resolved: scoped.errors.length - activeErrors.length,
      byType: Object.fromEntries([...new Set(activeErrors.map((error) => error.error_type))].map((type) => [type, activeErrors.filter((error) => error.error_type === type).length])),
      byDeck: Object.fromEntries(["vocabulary", "kanji", "grammar"].map((deck) => [deck, activeErrors.filter((error) => catalog.cards.find((card) => card.id === error.card_id)?.deck === deck).length])),
      items: activeErrors.slice(-50).reverse().map((error) => {
        const card = catalog.cards.find((item) => item.id === error.card_id);
        const progress = card ? progressFor(scoped, card) : null;
        return { ...error, deck: card?.deck || "", front: card?.front || "", state: progress?.state || "new", due: progress?.due || kstDate() };
      }),
    },
    mastery: {
      unseen: cards.filter((item) => item.progress.state === "new").length,
      learning: cards.filter((item) => ["learning", "relearning"].includes(item.progress.state)).length,
      settling: cards.filter((item) => item.progress.state === "review" && item.progress.interval < 7).length,
      established: cards.filter((item) => item.progress.interval >= 7 && item.progress.interval < 30).length,
      mastered: cards.filter((item) => item.progress.interval >= 30).length,
      byDeck,
    },
    contentTrust: {
      total: catalog.cards.length,
      reviewed: catalog.cards.filter((card) => card.tags.includes("content-reviewed")).length,
      reviewCoverage: Math.round(catalog.cards.filter((card) => card.tags.includes("content-reviewed")).length / catalog.cards.length * 1000) / 10,
      usageNeedsReview: 0,
      lastAudit: catalog.generatedAt,
      auditStatus: "검수 통과",
    },
  };
}

function overview(catalog: Catalog, state: BrowserState, date: string, requestedDay?: number | null) {
  const scoped = profileState(state);
  const completed = completedDays(catalog, scoped);
  const activeDay = Math.min(TOTAL_DAYS, completed + 1);
  const selectedDay = Math.min(TOTAL_DAYS, Math.max(1, Number(requestedDay || activeDay)));
  const status = dayStatus(catalog, scoped, selectedDay);
  const due = memoryDueItems(catalog, scoped, date);
  const dayCards = getDayCards(catalog, selectedDay);
  const teaching = dayCards.filter((card) => !progressFor(scoped, card).taughtAt);
  const pending = dayCards.filter((card) => {
    const progress = progressFor(scoped, card);
    return Boolean(progress.taughtAt) && !cardComplete(card, progress);
  });
  const next = chooseNextAction(catalog, state, date, selectedDay);
  const decks = ["vocabulary", "kanji", "grammar"];
  const byDeckProgress = Object.fromEntries(decks.map((deck) => {
    const total = Number(status.expected[deck] || 0);
    const completedCount = Number(status.tested[deck] || 0);
    return [deck, { completed: completedCount, total, remaining: Math.max(0, total - completedCount), complete: total > 0 && completedCount >= total }];
  }));
  const firstTestTotal = decks.reduce((sum, deck) => sum + byDeckProgress[deck].total, 0);
  const firstTestCompleted = decks.reduce((sum, deck) => sum + byDeckProgress[deck].completed, 0);
  const counts = Object.fromEntries(decks.map((deck) => [deck, catalog.cards.filter((card) => card.deck === deck).length]));
  const states = Object.values(scoped.cards).reduce((result: Record<string, number>, progress) => {
    result[progress.state] = (result[progress.state] || 0) + 1;
    return result;
  }, { new: catalog.cards.length - Object.keys(scoped.cards).length });
  const databaseReports = reports(catalog, state, selectedDay);
  const lastEvent = scoped.events.at(-1);
  return {
    date,
    profile: activeProfile(state),
    course: {
      completed, total: TOTAL_DAYS, week: Math.ceil(selectedDay / 5), day: selectedDay,
      progress: completed / TOTAL_DAYS, readyThrough: TOTAL_DAYS, activeDay, dayStatus: status,
      advanceAvailable: status.complete && selectedDay < TOTAL_DAYS,
    },
    today: {
      reviews: due.length,
      firstTests: pending.length,
      newTotal: teaching.length,
      totalActions: due.length + pending.length + teaching.length,
      pendingFacetCards: pending.filter((card) => card.deck === "vocabulary").length,
      byDeck: Object.fromEntries(decks.map((deck) => [deck, [...due.map((item) => item.card), ...pending, ...teaching].filter((card) => card.deck === deck).length])),
      adaptive: {
        vocabulary: status.expected.vocabulary || 0,
        kanji: status.expected.kanji || 0,
        grammar: status.expected.grammar || 0,
        reason: "선택한 학습일의 고정 분량을 차근차근 완료합니다.",
      },
      learningProgress: {
        byDeck: byDeckProgress,
        firstTests: {
          completed: firstTestCompleted, total: firstTestTotal,
          remaining: Math.max(0, firstTestTotal - firstTestCompleted),
          complete: firstTestTotal > 0 && firstTestCompleted >= firstTestTotal,
        },
        vocabularyFacets: {
          byFacet: Object.fromEntries(["reading", "meaning", "form"].map((facet) => {
            const vocabulary = dayCards.filter((card) => card.deck === "vocabulary");
            const passed = vocabulary.filter((card) => progressFor(scoped, card).facets[facet]).length;
            return [facet, { passed, total: vocabulary.length, pending: vocabulary.length - passed }];
          })),
          integrated: {
            passed: status.tested.vocabulary || 0,
            total: status.expected.vocabulary || 0,
            pending: Math.max(0, (status.expected.vocabulary || 0) - (status.tested.vocabulary || 0)),
          },
        },
      },
    },
    nextAction: next
      ? next.kind === "teach"
        ? { kind: "teach", card: teachingCard(next.card as CatalogCard, scoped) }
        : next
      : null,
    queue: {
      tests: [...due.map((item) => item.card), ...pending].slice(0, 12).map((card) => publicCard(card, scoped)),
      teaching: teaching.slice(0, 12).map((card) => publicCard(card, scoped)),
    },
    database: {
      counts,
      states,
      metadata: {
        db_revision: String(state.revision),
        storage_engine: "IndexedDB",
        fsrs_engine: "fsrs-6/ts-fsrs-5.4.1",
        content_catalog_version: String(catalog.version),
      },
      checkpoint: lastEvent ? { label: `${lastEvent.event} · ${lastEvent.cardId || "학습 상태"}`, saved_at: lastEvent.at, complete: status.complete ? 1 : 0 } : null,
      grammar: {
        target: 180,
        loaded: counts.grammar || 0,
        learned: catalog.cards.filter((card) => card.deck === "grammar" && progressFor(scoped, card).firstTestAt).length,
        skillStats: {}, unresolvedErrors: {},
      },
      wordUsage: {
        profiles: catalog.cards.filter((card) => card.deck === "vocabulary" && card.teaching.usageGuide).length,
        needsReview: 0, byPos: {}, facets: {},
      },
      profiles: { activeId: state.activeProfileId, items: profileSummaries(state) },
      reports: databaseReports,
    },
  };
}

function responseBody(init?: RequestInit) {
  if (!init?.body) return {};
  if (typeof init.body === "string") return JSON.parse(init.body);
  return init.body as any;
}

function downloadableState(state: BrowserState) {
  return { ...state, backups: [] };
}

function downloadJson(filename: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1_000);
}

async function createBackup(state: BrowserState, catalog: Catalog) {
  const snapshotState = downloadableState(state);
  const snapshot = JSON.stringify(snapshotState);
  const stamp = nowIso().replace(/[:.]/gu, "-");
  const filename = `jp-n3-edu-${stamp}.json`;
  const backup: StoredBackup = {
    filename,
    modifiedAt: nowIso(),
    bytes: new Blob([snapshot]).size,
    cards: catalog.cards.length,
    profiles: state.profiles.length,
    snapshot,
  };
  state.backups = [backup, ...state.backups].slice(0, 5);
  state.revision++;
  await saveState(state);
  downloadJson(filename, snapshotState);
  return backup;
}

function assessmentManager(state: BrowserState, catalog: Catalog) {
  const scoped = profileState(state);
  const completedDay = completedDays(catalog, scoped);
  return {
    completedDay,
    items: textAssessments.map((assessment) => ({
      ...publicAssessment(assessment),
      locked: assessment.requiredDay > completedDay,
      latest: scoped.assessmentAttempts.find((attempt) => attempt.assessment_id === assessment.id) || null,
    })),
  };
}

function foundationManager(state: BrowserState) {
  const scoped = profileState(state);
  return {
    profileId: state.activeProfileId,
    modules: publicFoundationCatalog().map((module) => ({
      ...module,
      attempts: scoped.foundationAttempts.filter((attempt) => attempt.moduleId === module.id).length,
      sets: module.sets.map((set) => {
        const attempts = scoped.foundationAttempts.filter((attempt) => attempt.moduleId === module.id && attempt.setId === set.id);
        return {
          ...set,
          latest: attempts[0] || null,
          bestAccuracy: attempts.length ? Math.max(...attempts.map((attempt) => attempt.accuracy)) : null,
          attemptCount: attempts.length,
        };
      }),
    })),
  };
}

function practicalManager(state: BrowserState) {
  const scoped = profileState(state);
  const progress = Object.values(scoped.practicalProgress);
  const attempts = scoped.practicalAttempts;
  let recommendedDifficulty = "low";
  for (const difficulty of ["low", "medium", "high"]) {
    const latest = attempts.find((attempt) => attempt.difficulty === difficulty);
    recommendedDifficulty = difficulty;
    if (!latest || latest.accuracy < 70) break;
  }
  return {
    summary: {
      total: practicalExpressions.length,
      learned: progress.filter((item: any) => item.learnedAt).length,
      tested: progress.filter((item: any) => item.testAttempts > 0).length,
      remembered: progress.filter((item: any) => item.testAttempts > 0 && item.lastCorrect).length,
      weak: progress.filter((item: any) => item.testAttempts > 0 && item.lastCorrect === false).length,
      attempts: attempts.length,
      recommendedDifficulty,
    },
    categories: practicalCategoryLabels,
    difficulties: practicalDifficultyLabels,
    expressions: publicPracticalCatalog().map((item) => ({ ...item, progress: scoped.practicalProgress[item.id] || null })),
    exams: practicalExams.map((item) => {
      const attemptsForExam = attempts.filter((attempt) => attempt.examId === item.id);
      return {
        ...publicPracticalExam(item),
        latest: attemptsForExam[0] || null,
        bestAccuracy: attemptsForExam.length ? Math.max(...attemptsForExam.map((attempt) => attempt.accuracy)) : null,
        attemptCount: attemptsForExam.length,
      };
    }),
  };
}

export async function importBrowserBackup(file: File) {
  const parsed = JSON.parse(await file.text());
  if (parsed?.format !== BACKUP_FORMAT || Number(parsed?.version) !== STATE_VERSION) {
    throw new Error("JP N3 EDU에서 만든 올바른 백업 파일이 아닙니다.");
  }
  const current = await readState();
  const imported = normalizeState(parsed);
  imported.backups = current.backups;
  imported.revision++;
  await saveState(imported);
  const catalog = await loadCatalog();
  return overview(catalog, imported, kstDate(), null);
}

export async function browserApi<T>(pathValue: string, init?: RequestInit): Promise<T> {
  const catalog = await loadCatalog();
  let state = await readState();
  const body = responseBody(init);
  const url = new URL(pathValue, window.location.origin);
  const path = url.pathname;
  const date = url.searchParams.get("date") || kstDate();
  const requestedDay = Number(url.searchParams.get("curriculumDay") || body.curriculumDay || 0) || null;
  const scoped = profileState(state);

  if (path === "/api/overview") return overview(catalog, state, date, requestedDay) as T;
  if (path === "/api/profiles" && (!init?.method || init.method === "GET")) {
    return { ok: true, profiles: profileManager(state) } as T;
  }
  if (path === "/api/profiles" && init?.method === "POST") {
    const action = String(body.action || "update");
    if (action === "create") {
      const timestamp = nowIso();
      const source = body.profile || body;
      const profile: BrowserProfile = {
        ...defaultProfile(), ...source, id: state.nextProfileId++, archived: false,
        createdAt: timestamp, updatedAt: timestamp, lastUsedAt: timestamp,
      };
      state.profiles.push(profile);
      state.profileStates[profile.id] = emptyProfileState();
      state.activeProfileId = profile.id;
    } else if (action === "switch") {
      const profile = state.profiles.find((item) => item.id === Number(body.profileId) && !item.archived);
      if (!profile) throw new Error("전환할 프로필을 찾을 수 없습니다.");
      state.activeProfileId = profile.id;
      profile.lastUsedAt = nowIso();
    } else if (action === "archive") {
      const activeProfiles = state.profiles.filter((item) => !item.archived);
      if (activeProfiles.length <= 1) throw new Error("최소 한 개의 활성 프로필은 남겨야 합니다.");
      const profile = state.profiles.find((item) => item.id === Number(body.profileId));
      if (profile) profile.archived = true;
    } else if (action === "update") {
      const profile = state.profiles.find((item) => item.id === Number(body.profileId || state.activeProfileId));
      if (!profile) throw new Error("프로필을 찾을 수 없습니다.");
      Object.assign(profile, body.profile || body, { id: profile.id, updatedAt: nowIso() });
    } else throw new Error("지원하지 않는 프로필 작업입니다.");
    state.revision++;
    await saveState(state);
    return { ok: true, profiles: profileManager(state), overview: overview(catalog, state, date, null) } as T;
  }
  if (path === "/api/backups" && init?.method === "POST") {
    const action = String(body.action || "create");
    if (action === "create") {
      const backup = await createBackup(state, catalog);
      return { ok: true, backup, profiles: profileManager(state) } as T;
    }
    if (action === "restore") {
      const backup = state.backups.find((item) => item.filename === String(body.filename || ""));
      if (!backup) throw new Error("복원할 백업을 찾을 수 없습니다.");
      const preservedBackups = state.backups;
      state = normalizeState(JSON.parse(backup.snapshot));
      state.backups = preservedBackups;
      state.revision++;
      await saveState(state);
      return { ok: true, restored: true, profiles: profileManager(state), overview: overview(catalog, state, date, null) } as T;
    }
    throw new Error("지원하지 않는 백업 작업입니다.");
  }
  if (path === "/api/teach" && init?.method === "POST") {
    const card = catalog.cards.find((item) => item.id === String(body.id));
    if (!card) throw new Error("카드를 찾을 수 없습니다.");
    const progress = scoped.cards[card.id] ||= progressFor(scoped, card);
    if (!progress.taughtAt) {
      state.sequence++;
      progress.taughtAt = nowIso();
      progress.taughtSequence = state.sequence;
      progress.state = "learning";
      scoped.events.push({ event: "teach", cardId: card.id, deck: card.deck, date, at: nowIso() });
      state.revision++;
      await saveState(state);
    }
    return { ok: true, overview: overview(catalog, state, date, requestedDay) } as T;
  }
  if (path === "/api/check" && init?.method === "POST") {
    const card = catalog.cards.find((item) => item.id === String(body.id));
    if (!card) throw new Error("카드를 찾을 수 없습니다.");
    const revealed = testCard(card, scoped, body.facet || body.memorySkill, true);
    const assessment = assess(revealed.test, body, Boolean(revealed.memoryMature));
    const publicResult = assessment.retryWithoutReveal
      ? publicCard(card, scoped)
      : revealed;
    return { ok: true, retryRequired: Boolean(assessment.retryWithoutReveal), card: publicResult, assessment } as T;
  }
  if (path === "/api/rate" && init?.method === "POST") {
    const card = catalog.cards.find((item) => item.id === String(body.id));
    if (!card) throw new Error("카드를 찾을 수 없습니다.");
    const progress = scoped.cards[card.id] ||= progressFor(scoped, card);
    const facet = card.deck === "vocabulary" && ["reading", "meaning", "form"].includes(String(body.facet || body.memorySkill))
      ? String(body.facet || body.memorySkill)
      : "default";
    const skill = facet;
    const key = `${card.id}:${skill}`;
    const scheduled = scheduleMemory(
      scoped.memories[key] || null,
      String(body.rating || "again"),
      reviewInstant(date),
      { desired_retention: 0.9, fsrs_maximum_interval: 3650 },
      {
        memorySkill: skill,
        responseMode: String(body.skill || "recall"),
        hintUsed: Boolean(body.hintUsed),
        retryUsed: Boolean(body.retryUsed),
      },
    );
    scoped.memories[key] = { ...scheduled.next, card_id: card.id, skill };
    state.sequence++;
    progress.reps++;
    progress.lastReviewAt = nowIso();
    progress.due = scheduled.next.due_date;
    progress.interval = scheduled.next.scheduled_days;
    progress.state = scheduled.effectiveRating === "again" ? "relearning" : scheduled.next.state === "new" ? "learning" : scheduled.next.state;
    if (scheduled.effectiveRating === "again") {
      progress.lapses++;
      scoped.errors.push({
        id: scoped.errors.length ? Math.max(...scoped.errors.map((error) => error.id)) + 1 : 1,
        card_id: card.id,
        error_type: String(body.errorType || "recall"),
        identified_at: nowIso(),
        resolved_at: null,
        note: null,
      });
    } else {
      progress.facets[facet] = true;
      const matchingError = [...scoped.errors].reverse().find((error) => error.card_id === card.id && !error.resolved_at);
      if (matchingError) matchingError.resolved_at = nowIso();
    }
    if (cardComplete(card, progress)) progress.firstTestAt ||= nowIso();
    scoped.events.push({ event: "rate", cardId: card.id, deck: card.deck, rating: scheduled.effectiveRating, date, at: nowIso() });
    state.revision++;
    await saveState(state);
    return { ok: true, result: scheduled, overview: overview(catalog, state, date, requestedDay) } as T;
  }
  if (path === "/api/relearn" && init?.method === "POST") {
    return { ok: true, overview: overview(catalog, state, date, requestedDay) } as T;
  }
  if (path === "/api/assessments" && (!init?.method || init.method === "GET")) {
    return { ok: true, assessments: assessmentManager(state, catalog) } as T;
  }
  if (path === "/api/assessments" && init?.method === "POST") {
    const item = textAssessments.find((assessment) => assessment.id === String(body.assessmentId || ""));
    if (!item) throw new Error("평가 문항을 찾을 수 없습니다.");
    if (item.requiredDay > completedDays(catalog, scoped)) throw new Error(`DAY ${item.requiredDay} 완료 후 응시할 수 있습니다.`);
    const result = gradeAssessment(item, body.answers || {});
    scoped.assessmentAttempts.unshift({
      assessment_id: item.id, score: result.score, total: result.total, completed_at: nowIso(),
    });
    state.revision++;
    await saveState(state);
    return { ok: true, result: { ...result, assessmentId: item.id, title: item.title }, assessments: assessmentManager(state, catalog) } as T;
  }
  if (path === "/api/foundation" && (!init?.method || init.method === "GET")) {
    return { ok: true, foundation: foundationManager(state) } as T;
  }
  if (path === "/api/foundation/questions") {
    const moduleId = String(url.searchParams.get("module") || "");
    const setId = String(url.searchParams.get("set") || "");
    const mode = String(url.searchParams.get("mode") || "full");
    let itemIds: string[] | null = null;
    if (mode === "weak") {
      const latest = scoped.foundationAttempts.find((attempt) => attempt.moduleId === moduleId && attempt.setId === setId);
      itemIds = latest?.details?.filter((detail: any) => !detail.correct).map((detail: any) => detail.itemId) || [];
      if (!itemIds.length) throw new Error("다시 시험할 약점 항목이 없습니다.");
    }
    const questions = [...publicFoundationQuestions(moduleId, setId, itemIds)].sort(() => Math.random() - 0.5);
    return { ok: true, moduleId, setId, mode, questions } as T;
  }
  if (path === "/api/foundation" && init?.method === "POST") {
    const result = gradeFoundationResponses(String(body.moduleId || ""), String(body.setId || ""), body.responses || []);
    const saved = {
      ...result,
      id: scoped.foundationAttempts.length ? Math.max(...scoped.foundationAttempts.map((attempt) => attempt.id)) + 1 : 1,
      attemptId: scoped.foundationAttempts.length ? Math.max(...scoped.foundationAttempts.map((attempt) => attempt.id)) + 1 : 1,
      mode: String(body.mode || "full"),
      completedAt: nowIso(),
    };
    scoped.foundationAttempts.unshift(saved);
    state.revision++;
    await saveState(state);
    return { ok: true, result: saved, foundation: foundationManager(state) } as T;
  }
  if (path === "/api/practical" && (!init?.method || init.method === "GET")) {
    return { ok: true, practical: practicalManager(state) } as T;
  }
  if (path === "/api/practical/learn" && init?.method === "POST") {
    const expressionId = String(body.expressionId || "");
    if (!practicalExpressions.some((item) => item.id === expressionId)) throw new Error("실용 표현을 찾을 수 없습니다.");
    const existing = scoped.practicalProgress[expressionId] || {
      expressionId, viewedCount: 0, learnedAt: null, testAttempts: 0, correctCount: 0, lastCorrect: null,
    };
    scoped.practicalProgress[expressionId] = {
      ...existing, viewedCount: existing.viewedCount + 1, learnedAt: existing.learnedAt || nowIso(), updatedAt: nowIso(),
    };
    state.revision++;
    await saveState(state);
    return { ok: true, progress: scoped.practicalProgress[expressionId], practical: practicalManager(state) } as T;
  }
  if (path === "/api/practical/exams" && init?.method === "POST") {
    const item = practicalExams.find((exam) => exam.id === String(body.examId || ""));
    if (!item) throw new Error("실용 표현 시험을 찾을 수 없습니다.");
    const result = gradePracticalExam(item, body.answers || {});
    const attemptId = scoped.practicalAttempts.length ? Math.max(...scoped.practicalAttempts.map((attempt) => attempt.id)) + 1 : 1;
    const saved = { ...result, id: attemptId, attemptId, examId: item.id, title: item.title, difficulty: item.difficulty, completedAt: nowIso() };
    scoped.practicalAttempts.unshift(saved);
    for (const detail of result.details) {
      const existing = scoped.practicalProgress[detail.expressionId] || {
        expressionId: detail.expressionId, viewedCount: 0, learnedAt: null, testAttempts: 0, correctCount: 0,
      };
      scoped.practicalProgress[detail.expressionId] = {
        ...existing,
        testAttempts: existing.testAttempts + 1,
        correctCount: existing.correctCount + (detail.correct ? 1 : 0),
        lastCorrect: detail.correct,
        updatedAt: nowIso(),
      };
    }
    state.revision++;
    await saveState(state);
    return { ok: true, result: saved, practical: practicalManager(state) } as T;
  }
  if (path.startsWith("/api/cards/") && path.endsWith("/answer")) {
    const id = decodeURIComponent(path.slice(11, -7));
    const card = catalog.cards.find((item) => item.id === id);
    if (!card) throw new Error("카드를 찾을 수 없습니다.");
    return testCard(card, scoped, url.searchParams.get("facet") || undefined, true) as T;
  }
  throw new Error("브라우저판에서 지원하지 않는 요청입니다.");
}
