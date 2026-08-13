import assert from "node:assert/strict";
import test from "node:test";

import {
  foundationModules,
  gradeFoundationResponses,
  normalizeFoundationResponse,
  publicFoundationCatalog,
  publicFoundationQuestions,
} from "./foundation-memory.mjs";

test("foundation catalog covers kana, numbers, calendar, and counters without duplicate ids", () => {
  assert.deepEqual(foundationModules.map((module) => module.id), ["hiragana", "katakana", "numbers", "calendar", "counters"]);
  const expectedTotals = { hiragana: 104, katakana: 104, numbers: 38, calendar: 72, counters: 70 };
  for (const module of foundationModules) {
    const items = module.sets.flatMap((set) => set.items);
    assert.equal(items.length, expectedTotals[module.id]);
    assert.equal(new Set(items.map((item) => item.id)).size, items.length);
  }
  const katakana = foundationModules.find((module) => module.id === "katakana").sets.flatMap((set) => set.items);
  assert(katakana.every((item) => !/[ぁ-ゖ]/u.test(item.answer)));
  assert(katakana.some((item) => item.answer === "キャ"));
});

test("public questions hide answers while the reference catalog remains a deliberate study sheet", () => {
  const catalog = publicFoundationCatalog();
  const basic = catalog.find((module) => module.id === "hiragana").sets.find((set) => set.id === "basic");
  assert.equal(basic.total, 46);
  assert.equal(basic.reference[0].value, "あ");
  const questions = publicFoundationQuestions("hiragana", "basic");
  assert.equal(questions.length, 46);
  assert.equal("answer" in questions[0], false);
});

test("foundation grading is strict about script but accepts documented alternate readings", () => {
  assert.equal(normalizeFoundationResponse(" じゅっぷん。 "), "じゅっぷん");
  const numberQuestion = publicFoundationQuestions("numbers", "basic").find((question) => question.cue === "4");
  const numberResult = gradeFoundationResponses("numbers", "basic", [{ itemId: numberQuestion.id, response: "し", elapsedMs: 1200 }]);
  assert.equal(numberResult.correct, 1);

  const kanaQuestion = publicFoundationQuestions("katakana", "basic").find((question) => question.cue.includes("카"));
  assert.equal(gradeFoundationResponses("katakana", "basic", [{ itemId: kanaQuestion.id, response: "カ", elapsedMs: 900 }]).correct, 1);
  assert.equal(gradeFoundationResponses("katakana", "basic", [{ itemId: kanaQuestion.id, response: "か", elapsedMs: 900 }]).correct, 0);
});

test("basic numbers are split into readable learning groups", () => {
  const basic = publicFoundationCatalog().find((module) => module.id === "numbers").sets.find((set) => set.id === "basic");
  const counts = Object.fromEntries([...new Set(basic.reference.map((item) => item.group))].map((group) => [
    group,
    basic.reference.filter((item) => item.group === group).length,
  ]));
  assert.deepEqual(counts, { "0~10 기본 수": 11, "20~100 단위 수": 9 });
});
