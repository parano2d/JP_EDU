import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createVerifiedBackup, restoreVerifiedBackup, verifyBackupFile } from "../coach/data/backup-service.mjs";
import {
  addError,
  addReview,
  archiveProfile,
  createProfile,
  getActiveProfileId,
  getCard,
  listProfiles,
  openDatabase,
  saveCard,
  switchProfile,
  updateProfile,
  validateDatabase,
} from "../coach/data/store.mjs";

function seedCard() {
  return {
    id: "profile-test-card",
    deck: "vocabulary",
    card_type: "vocabulary",
    front: "予定",
    back: "히라가나 읽기: よてい\n뜻: 예정",
    tags: ["day001", "content-reviewed"],
    state: "new",
    interval: 0,
    ease: 2.5,
    due: "2026-07-27",
    reps: 0,
    lapses: 0,
    created: "2026-07-27",
    suspended: false,
    source: "test",
  };
}

test("profile learning state, reviews, and errors remain isolated", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "jp-n3-profile-"));
  const dbPath = path.join(root, "nihongo-coach.db");
  const db = openDatabase({ dbPath });
  try {
    const firstId = getActiveProfileId(db);
    saveCard(db, seedCard(), firstId);
    const firstCard = getCard(db, "profile-test-card", firstId);
    saveCard(db, { ...firstCard, state: "review", interval: 10, reps: 2, taught_at: "2026-07-27T09:00:00+09:00", first_test_at: "2026-07-27T09:05:00+09:00" }, firstId);
    addReview(db, { event: "review", date: "2026-07-27", card_id: firstCard.id, rating: "good", created_at: "2026-07-27T09:05:00+09:00", profile_id: firstId });

    const second = createProfile(db, { name: "두 번째 학습자", courseStart: "2026-07-27" });
    switchProfile(db, second.id);
    const secondCard = getCard(db, "profile-test-card");
    assert.equal(secondCard.state, "new");
    assert.equal(secondCard.reps, 0);
    const secondReview = addReview(db, { event: "review", date: "2026-07-28", card_id: secondCard.id, rating: "again", created_at: "2026-07-28T09:05:00+09:00" });
    addError(db, { card_id: secondCard.id, review_id: secondReview, error_type: "meaning", identified_at: "2026-07-28T09:05:00+09:00" });

    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM reviews WHERE profile_id=?").get(second.id).count, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM errors WHERE profile_id=?").get(second.id).count, 1);
    switchProfile(db, firstId);
    assert.equal(getCard(db, "profile-test-card").state, "review");
    assert.equal(getCard(db, "profile-test-card").interval, 10);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM errors WHERE profile_id=?").get(firstId).count, 0);
    assert.equal(listProfiles(db).length, 2);
    assert.equal(validateDatabase(db).profiles, 2);
    switchProfile(db, second.id);
    archiveProfile(db, second.id);
    assert.equal(getActiveProfileId(db), firstId);
    assert.equal(listProfiles(db).length, 1);
  } finally {
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("verified backup restores all profiles and their separate progress", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "jp-n3-backup-"));
  const dbPath = path.join(root, "nihongo-coach.db");
  let db = openDatabase({ dbPath });
  const firstId = getActiveProfileId(db);
  saveCard(db, seedCard(), firstId);
  const second = createProfile(db, { name: "복원 대상" });
  db.close();

  try {
    const backup = createVerifiedBackup(dbPath, { reason: "test" });
    assert.equal(backup.integrity, "ok");
    assert.equal(backup.profiles, 2);

    db = openDatabase({ dbPath });
    updateProfile(db, second.id, { name: "변경된 이름" });
    db.close();
    db = null;

    const restored = restoreVerifiedBackup(dbPath, backup.filename);
    assert.equal(restored.restored.integrity, "ok");
    assert.equal(verifyBackupFile(dbPath).profiles, 2);
    db = openDatabase({ dbPath });
    assert.equal(listProfiles(db).find((profile) => profile.id === second.id).name, "복원 대상");
  } finally {
    db?.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
