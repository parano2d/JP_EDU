import assert from "node:assert/strict";
import test from "node:test";

import {
  gradePracticalExam,
  practicalExams,
  practicalExpressions,
  publicPracticalExam,
  validatePracticalContent,
} from "./practical-expressions.mjs";

test("practical catalog is reviewed, balanced, and covered exactly once by exams", () => {
  const audit = validatePracticalContent();
  assert.deepEqual(audit.errors, []);
  assert.equal(audit.ok, true);
  assert.equal(audit.expressions, 36);
  assert.equal(audit.exams, 6);
  assert.deepEqual(audit.byDifficulty, { low: 12, medium: 12, high: 12 });
});

test("public practical exams never expose answers or explanations", () => {
  for (const item of practicalExams) {
    const publicExam = publicPracticalExam(item);
    for (const question of publicExam.questions) {
      assert.equal("correct" in question, false);
      assert.equal("accepted" in question, false);
      assert.equal("answer" in question, false);
      assert.equal("explanation" in question, false);
    }
  }
});

test("practical grading handles both choices and tolerant Japanese input", () => {
  const item = practicalExams.find((entry) => entry.id === "practical-medium-01");
  const answers = {
    q1: 0,
    q2: "見直す。",
    q3: 2,
    q4: "引き受けました",
    q5: 1,
    q6: "思い出しました",
  };
  const result = gradePracticalExam(item, answers);
  assert.equal(result.score, 6);
  assert.equal(result.accuracy, 100);
  assert.equal(result.passed, true);
  assert.equal(result.details.length, 6);
});

test("practical examples include Japanese ruby and Korean meaning", () => {
  for (const item of practicalExpressions) {
    assert.match(item.exampleRuby, /[一-龯々]+\[[^\]]+\]/u, `${item.id} ruby`);
    assert.match(item.exampleMeaning, /[가-힣]/u, `${item.id} Korean meaning`);
  }
});
