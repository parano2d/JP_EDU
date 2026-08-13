import { Rating, createEmptyCard, fsrs } from "ts-fsrs";

export const FSRS_ENGINE_VERSION = "fsrs-6/ts-fsrs-5.4.1";

const ratingMap = Object.freeze({
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
});

const stateMap = Object.freeze({
  0: "new",
  1: "learning",
  2: "review",
  3: "relearning",
});

function capRating(requested, maximum) {
  const order = ["again", "hard", "good", "easy"];
  return order.indexOf(requested) <= order.indexOf(maximum) ? requested : maximum;
}

function schedulerFor(settings = {}) {
  return fsrs({
    request_retention: Number(settings.desired_retention || 0.9),
    maximum_interval: Number(settings.fsrs_maximum_interval || 3650),
    enable_fuzz: false,
    enable_short_term: false,
  });
}

function kstDate(value) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(value));
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function reviewInstant(date, now = new Date()) {
  return date === kstDate(now) ? now : new Date(`${date}T12:00:00+09:00`);
}

export function dueDateKst(value) {
  return kstDate(value);
}

function toFsrsCard(memory, reviewedAt) {
  if (!memory || memory.bootstrap || !memory.last_review_at || Number(memory.stability) <= 0) {
    return createEmptyCard(reviewedAt);
  }
  return {
    due: new Date(memory.due_at),
    stability: Number(memory.stability),
    difficulty: Number(memory.difficulty),
    elapsed_days: Number(memory.elapsed_days || 0),
    scheduled_days: Number(memory.scheduled_days || 0),
    learning_steps: Number(memory.learning_steps || 0),
    reps: Number(memory.reps || 0),
    lapses: Number(memory.lapses || 0),
    state: Number(memory.fsrs_state),
    last_review: new Date(memory.last_review_at),
  };
}

function oneCalendarDayAfter(value) {
  const result = new Date(value);
  result.setUTCDate(result.getUTCDate() + 1);
  return result;
}

function sameKstDate(left, right) {
  if (!left || !right) return false;
  return kstDate(left) === kstDate(right);
}

export function scheduleMemory(memory, requestedRating, reviewedAt, settings = {}, evidence = {}) {
  if (!ratingMap[requestedRating]) throw new Error(`Invalid FSRS rating: ${requestedRating}`);
  const recognitionOnly = String(evidence.responseMode || "").includes("choice");
  const firstReliableSuccess = Number(memory?.confirmed_successes || 0) < 2 || Number(memory?.reps || 0) < 2;
  let effectiveRating = requestedRating;
  let capReason = null;

  if (evidence.retryUsed && effectiveRating !== "again") {
    effectiveRating = capRating(effectiveRating, "hard");
    capReason = "오타 재입력 성공은 Hard 상한을 적용했습니다.";
  } else if (evidence.hintUsed && effectiveRating !== "again") {
    effectiveRating = capRating(effectiveRating, "hard");
    capReason = "힌트를 사용한 정답은 Hard 상한을 적용했습니다.";
  } else if (recognitionOnly && effectiveRating !== "again") {
    effectiveRating = capRating(effectiveRating, "good");
    capReason = "객관식 정답은 운에 의한 성공을 막기 위해 Good 상한을 적용했습니다.";
  } else if (effectiveRating === "easy" && firstReliableSuccess) {
    effectiveRating = "good";
    capReason = "서로 다른 날의 무힌트 성공이 누적되기 전에는 Easy를 사용하지 않습니다.";
  }

  const scheduler = schedulerFor(settings);
  const sourceCard = toFsrsCard(memory, reviewedAt);
  const result = scheduler.next(sourceCard, reviewedAt, ratingMap[effectiveRating]);
  let due = result.card.due;
  const reliableSuccess = ["good", "easy"].includes(effectiveRating)
    && !recognitionOnly && !evidence.hintUsed && !evidence.retryUsed
    && !sameKstDate(memory?.last_review_at, reviewedAt);
  const previousConfirmed = Number(memory?.confirmed_successes || 0);
  const confirmedSuccesses = effectiveRating === "again"
    ? 0
    : reliableSuccess ? previousConfirmed + 1 : previousConfirmed;
  const provisional = confirmedSuccesses < 2;
  if (provisional && effectiveRating !== "again") {
    const confirmationDue = oneCalendarDayAfter(reviewedAt);
    if (due > confirmationDue) due = confirmationDue;
  }

  const next = {
    skill: memory?.skill || evidence.memorySkill || "composite",
    fsrs_state: result.card.state,
    state: stateMap[result.card.state] || "review",
    due_at: due.toISOString(),
    due_date: dueDateKst(due),
    stability: result.card.stability,
    difficulty: result.card.difficulty,
    elapsed_days: result.card.elapsed_days,
    scheduled_days: Math.max(1, Math.round((due.getTime() - reviewedAt.getTime()) / 86_400_000)),
    learning_steps: result.card.learning_steps,
    reps: result.card.reps,
    lapses: result.card.lapses,
    last_review_at: reviewedAt.toISOString(),
    confirmed_successes: confirmedSuccesses,
    provisional: provisional ? 1 : 0,
    bootstrap: 0,
    scheduler_version: FSRS_ENGINE_VERSION,
  };

  return {
    requestedRating,
    effectiveRating,
    capReason,
    recognitionOnly,
    provisional,
    next,
    log: {
      rating: effectiveRating,
      state: result.log.state,
      due: result.log.due.toISOString(),
      stability: result.log.stability,
      difficulty: result.log.difficulty,
      elapsed_days: result.log.elapsed_days,
      scheduled_days: next.scheduled_days,
      review: result.log.review.toISOString(),
    },
  };
}

export function memoryRetrievability(memory, at) {
  if (!memory || memory.bootstrap || !memory.last_review_at || Number(memory.stability) <= 0) return 0;
  try {
    return schedulerFor({ desired_retention: memory.desired_retention || 0.9 })
      .get_retrievability(toFsrsCard(memory, new Date(at)), new Date(at), false);
  } catch {
    return 0;
  }
}
