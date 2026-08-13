import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { seedCards } from "../content/week01-04.mjs";
import {
  bumpRevision,
  exportCompatibility,
  insertCheckpoint,
  openDatabase,
  saveCard,
  setRuntimeState,
  timestampKst,
  withTransaction,
} from "../data/store.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const navigator = path.join(here, "navigator.mjs");
const finalizer = path.join(here, "..", "learning", "finalize-session.mjs");
const sourceWorkbook = path.join(here, "..", "N3_100일_학습관리표.xlsx");

function runScript(script, root, dbPath, args) {
  return JSON.parse(execFileSync(process.execPath, [script, ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      NODE_NO_WARNINGS: "1",
      NIHONGO_COACH_DB_PATH: dbPath,
      NIHONGO_COACH_PROJECT_ROOT: root,
    },
    stdio: ["ignore", "pipe", "pipe"],
  }));
}

async function withFixture(callback) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nihongo-coach-nav-"));
  const dbPath = path.join(root, "data", "nihongo-coach.db");
  const db = openDatabase({ dbPath });
  try {
    withTransaction(db, () => {
      for (const card of seedCards()) saveCard(db, card);
      insertCheckpoint(db, {
        saved_at: "2026-07-24T20:00:11+09:00",
        date: "2026-07-24",
        mode: "PC 모드",
        step: 2,
        label: "배치 점검 완료",
        minutes_spent: 26,
        complete: true,
      });
      setRuntimeState(db, "active_session", null);
      bumpRevision(db);
    });
    exportCompatibility(db, { root, dbPath });
    await fs.copyFile(sourceWorkbook, path.join(root, "N3_100일_학습관리표.xlsx"));
    await callback({
      root,
      dbPath,
      db,
      runNavigator: (args) => runScript(navigator, root, dbPath, args),
      runFinalizer: (args) => runScript(finalizer, root, dbPath, args),
    });
  } finally {
    db.close();
    const resolved = path.resolve(root);
    assert(resolved.startsWith(path.resolve(os.tmpdir())));
    await fs.rm(resolved, { recursive: true, force: true });
  }
}

test("mode navigation reports the latest savepoint and waits for a choice", async () => {
  await withFixture(async ({ runNavigator }) => {
    const report = runNavigator(["mode", "--mode", "PC", "--date", "2026-07-27"]);
    assert.equal(report.anchor, "PC 모드");
    assert.equal(report.latest_savepoint.label, "배치 점검 완료");
    assert.equal(report.progress.current_week, 1);
    assert.equal(report.today.new_teaching, 52);
    assert.equal(report.today.adaptive_load.vocabulary, 40);
    assert.equal(report.today.adaptive_load.kanji, 10);
    assert.equal(report.wait_for_user_choice, true);
    assert(report.choices.includes("진도 시작"));
  });
});

test("calendar date cannot advance an unfinished course week", async () => {
  await withFixture(async ({ runNavigator, db }) => {
    const report = runNavigator(["today", "--date", "2026-10-01"]);
    assert.equal(report.curriculum.week, 1);
    assert.equal(report.curriculum.session, 1);
    assert(report.study_cards.every((card) => {
      if (card.deck === "line_error") return true;
      const row = db.prepare("SELECT tags_json FROM cards WHERE id=?").get(card.id);
      return JSON.parse(row.tags_json).includes("week01");
    }));
  });
});

test("start and checkpoint persist through the DB and regenerate exports", async () => {
  await withFixture(async ({ root, runNavigator }) => {
    const started = runNavigator(["start", "--mode", "mobile", "--date", "2026-07-27"]);
    assert.equal(started.active_session.mode, "모바일 모드");
    const saved = runNavigator(["checkpoint", "--mode", "mobile", "--date", "2026-07-27", "--step", "3", "--label", "신규 교습 완료", "--minutes", "10"]);
    assert.equal(saved.ok, true);
    assert.equal(saved.checkpoint.complete, false);
    const exported = JSON.parse(await fs.readFile(path.join(root, "navigation", "session-state.json"), "utf8"));
    assert.equal(exported.active_session.step, 3);
    assert.equal(exported.last_checkpoint.label, "신규 교습 완료");
  });
});

test("학습종료 saves session and checkpoint in one transaction and verifies exports", async () => {
  await withFixture(async ({ root, db, runFinalizer }) => {
    const result = runFinalizer([
      "--mode", "PC",
      "--topic", "1주차 1회차 통합 테스트",
      "--duration", "20",
      "--accuracy", "85",
      "--strength", "가타카나 읽기",
      "--focus-next", "い형용사 부정",
      "--home-review", "오답 1장",
      "--date-time", "2026-07-27T18:00:00+09:00",
    ]);
    assert.equal(result.ok, true);
    assert.equal(result.database_saved, true);
    assert.equal(result.exports_saved, true);
    assert.equal(result.workbook_saved, true);
    const session = db.prepare("SELECT * FROM sessions WHERE id=?").get(result.session_id);
    const checkpoint = db.prepare("SELECT * FROM checkpoints WHERE id=?").get(result.checkpoint_id);
    assert.equal(session.topic, "1주차 1회차 통합 테스트");
    assert.equal(checkpoint.session_id, session.id);
    assert.equal(checkpoint.complete, 1);
    assert.equal(db.prepare("SELECT value_json FROM runtime_state WHERE key='active_session'").get().value_json, "null");
    assert.equal(await fs.stat(path.join(root, "logs", "progress.csv")).then(() => true), true);
    await assert.rejects(fs.access(path.join(root, "data", "workbook-sync-pending.json")));
  });
});
