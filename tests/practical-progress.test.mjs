import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { gradePracticalExam, practicalExams } from "../coach/content/practical-expressions.mjs";
import {
  createProfile,
  getActiveProfileId,
  listPracticalExamAttempts,
  listPracticalExpressionProgress,
  markPracticalExpressionLearned,
  openDatabase,
  savePracticalExamAttempt,
} from "../coach/data/store.mjs";

test("practical learning and exam history stay isolated by profile", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "jp-n3-practical-"));
  const dbPath = path.join(root, "coach.db");
  const db = openDatabase({ dbPath });
  try {
    const firstProfileId = getActiveProfileId(db);
    const secondProfile = createProfile(db, { name: "두 번째 연구원" });

    markPracticalExpressionLearned(db, "pe-001", firstProfileId);
    const item = practicalExams.find((entry) => entry.id === "practical-low-01");
    const answers = Object.fromEntries(item.questions.map((itemQuestion) => [itemQuestion.id, itemQuestion.correct]));
    const result = gradePracticalExam(item, answers);
    savePracticalExamAttempt(db, item.id, item.difficulty, answers, result, firstProfileId);

    assert.equal(listPracticalExpressionProgress(db, firstProfileId).length, 6);
    assert.equal(listPracticalExamAttempts(db, firstProfileId).length, 1);
    assert.deepEqual(listPracticalExpressionProgress(db, secondProfile.id), []);
    assert.deepEqual(listPracticalExamAttempts(db, secondProfile.id), []);
  } finally {
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
