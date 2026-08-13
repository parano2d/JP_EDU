import assert from "node:assert/strict";
import test from "node:test";

import { scheduleMemory } from "./fsrs-engine.mjs";

const settings = { desired_retention: 0.9, fsrs_maximum_interval: 3650 };
const friday = new Date("2026-07-31T03:00:00.000Z");

function stored(cardId, skill, scheduled) {
  return {
    profile_id: 1,
    card_id: cardId,
    skill,
    ...scheduled.next,
  };
}

test("a single fast success cannot graduate as Easy", () => {
  const result = scheduleMemory(null, "easy", friday, settings, {
    memorySkill: "meaning", responseMode: "meaning-input",
  });
  assert.equal(result.effectiveRating, "good");
  assert.equal(result.provisional, true);
  assert.equal(result.next.confirmed_successes, 1);
  assert.equal(result.next.due_date, "2026-08-01");
});

test("choice recognition never counts as reliable confirmation", () => {
  const result = scheduleMemory(null, "easy", friday, settings, {
    memorySkill: "meaning", responseMode: "meaning-choice",
  });
  assert.equal(result.effectiveRating, "good");
  assert.equal(result.recognitionOnly, true);
  assert.equal(result.next.confirmed_successes, 0);
  assert.equal(result.provisional, true);
});

test("two separate free recalls confirm memory before Easy is allowed", () => {
  const first = scheduleMemory(null, "good", friday, settings, {
    memorySkill: "reading", responseMode: "reading-input",
  });
  const secondAt = new Date(first.next.due_at);
  const second = scheduleMemory(stored("v", "reading", first), "good", secondAt, settings, {
    memorySkill: "reading", responseMode: "reading-input",
  });
  assert.equal(second.next.confirmed_successes, 2);
  assert.equal(second.provisional, false);

  const thirdAt = new Date(second.next.due_at);
  const third = scheduleMemory(stored("v", "reading", second), "easy", thirdAt, settings, {
    memorySkill: "reading", responseMode: "reading-input",
  });
  assert.equal(third.effectiveRating, "easy");
});

test("two successes on the same date count only once", () => {
  const first = scheduleMemory(null, "good", friday, settings, {
    memorySkill: "reading", responseMode: "reading-input",
  });
  const laterSameDate = new Date(friday.getTime() + 60 * 60 * 1000);
  const second = scheduleMemory(stored("v", "reading", first), "good", laterSameDate, settings, {
    memorySkill: "reading", responseMode: "reading-input",
  });
  assert.equal(second.next.confirmed_successes, 1);
  assert.equal(second.provisional, true);
});

test("a corrected typo is capped at Hard", () => {
  const result = scheduleMemory(null, "good", friday, settings, {
    memorySkill: "form", responseMode: "production-input", retryUsed: true,
  });
  assert.equal(result.effectiveRating, "hard");
  assert.match(result.capReason, /오타 재입력/);
});
