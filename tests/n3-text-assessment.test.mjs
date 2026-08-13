import assert from "node:assert/strict";
import test from "node:test";

import { gradeAssessment, publicAssessment, textAssessments } from "../coach/content/n3-text-assessments.mjs";

test("text N3 assessments have valid unique questions and hide answers publicly", () => {
  assert.equal(textAssessments.length, 6);
  assert.equal(new Set(textAssessments.map((item) => item.id)).size, textAssessments.length);
  assert.deepEqual(textAssessments.map((item) => item.requiredDay), [0, 20, 40, 60, 80, 100]);
  for (const assessment of textAssessments) {
    assert.match(assessment.passage, /[ぁ-んァ-ヶ一-龯]/u);
    assert.equal(assessment.questions.length, 3);
    assert.equal(new Set(assessment.questions.map((item) => item.id)).size, 3);
    for (const question of assessment.questions) {
      assert.equal(question.options.length, 4);
      assert(Number.isInteger(question.correct) && question.correct >= 0 && question.correct < 4);
      assert(question.explanation.length > 10);
    }
    const publicValue = publicAssessment(assessment);
    assert.equal(publicValue.questions.some((question) => "correct" in question || "explanation" in question), false);
    const perfectAnswers = Object.fromEntries(assessment.questions.map((question) => [question.id, question.correct]));
    const result = gradeAssessment(assessment, perfectAnswers);
    assert.equal(result.score, result.total);
  }
});
