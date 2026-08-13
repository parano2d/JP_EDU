import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  createProfile,
  getActiveProfileId,
  getFoundationWeakItemIds,
  listFoundationAttempts,
  openDatabase,
  saveFoundationAttempt,
  switchProfile,
} from "../coach/data/store.mjs";

test("foundation attempts are saved separately for each profile", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "jp-n3-foundation-"));
  const db = openDatabase({ dbPath: path.join(root, "nihongo-coach.db") });
  try {
    const firstId = getActiveProfileId(db);
    saveFoundationAttempt(db, {
      moduleId: "katakana", setId: "basic", total: 2, correct: 1, accuracy: 50,
      details: [
        { itemId: "kata-a", response: "ア", correct: true, elapsedMs: 900 },
        { itemId: "kata-i", response: "", correct: false, elapsedMs: 1400 },
      ],
    }, "full", firstId);
    assert.equal(listFoundationAttempts(db, firstId).length, 1);
    assert.deepEqual(getFoundationWeakItemIds(db, "katakana", "basic", firstId), ["kata-i"]);

    const second = createProfile(db, { name: "기초 재점검 학습자" });
    switchProfile(db, second.id);
    assert.equal(listFoundationAttempts(db).length, 0);
    assert.deepEqual(getFoundationWeakItemIds(db, "katakana", "basic"), []);
    switchProfile(db, firstId);
    assert.equal(listFoundationAttempts(db)[0].weakCount, 1);
  } finally {
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
