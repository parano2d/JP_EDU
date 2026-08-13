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
  getRevision,
  insertCheckpoint,
  openDatabase,
  saveCard,
  setMetadata,
  setRuntimeState,
  withTransaction,
} from "../data/store.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const readiness = path.join(here, "readiness.mjs");

function runCheck(root, dbPath, args, { expectFailure = false } = {}) {
  try {
    const output = execFileSync(process.execPath, [readiness, ...args], {
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_NO_WARNINGS: "1",
        NIHONGO_COACH_DB_PATH: dbPath,
        NIHONGO_COACH_PROJECT_ROOT: root,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (expectFailure) assert.fail("Expected readiness failure");
    return JSON.parse(output);
  } catch (error) {
    if (!expectFailure) throw error;
    return JSON.parse(String(error.stdout || "{}"));
  }
}

async function withFixture(callback) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nihongo-coach-ready-"));
  const dbPath = path.join(root, "data", "nihongo-coach.db");
  const db = openDatabase({ dbPath });
  try {
    withTransaction(db, () => {
      for (const card of seedCards().slice(0, 2)) saveCard(db, card);
      insertCheckpoint(db, {
        saved_at: "2026-07-27T18:00:00+09:00",
        date: "2026-07-27",
        mode: "PC 모드",
        step: 6,
        label: "테스트 학습 완료",
        minutes_spent: 20,
        complete: true,
      });
      setRuntimeState(db, "active_session", null);
      bumpRevision(db);
      setMetadata(db, "workbook_revision", String(getRevision(db)));
    });
    exportCompatibility(db, { root, dbPath });
    await fs.writeFile(path.join(root, "N3_100일_학습관리표.xlsx"), "test workbook", "utf8");
    await callback({ root, dbPath, db, run: (args, options) => runCheck(root, dbPath, args, options) });
  } finally {
    db.close();
    const resolved = path.resolve(root);
    assert(resolved.startsWith(path.resolve(os.tmpdir())));
    await fs.rm(resolved, { recursive: true, force: true });
  }
}

test("prepare and shutdown readiness validate DB, exports, checkpoint, and workbook revision", async () => {
  await withFixture(async ({ run }) => {
    const prepare = run(["check", "--phase", "prepare", "--date", "2026-07-27", "--stability-ms", "1000"]);
    assert.equal(prepare.ready, true);
    assert.equal(prepare.counts.database_revision, prepare.counts.workbook_revision);
    const shutdown = run(["check", "--phase", "shutdown", "--date", "2026-07-27", "--stability-ms", "1000"]);
    assert.equal(shutdown.ready, true);
  });
});

test("tampered derived export blocks readiness", async () => {
  await withFixture(async ({ root, run }) => {
    await fs.appendFile(path.join(root, "srs", "cards.json"), " ", "utf8");
    const report = run(["check", "--phase", "prepare", "--date", "2026-07-27", "--stability-ms", "1000"], { expectFailure: true });
    assert.equal(report.ready, false);
    assert(report.issues.some((issue) => issue.includes("verification failed")));
  });
});

test("pending workbook synchronization blocks shutdown readiness", async () => {
  await withFixture(async ({ root, run }) => {
    await fs.writeFile(path.join(root, "data", "workbook-sync-pending.json"), "{}\n", "utf8");
    const report = run(["check", "--phase", "shutdown", "--date", "2026-07-27", "--stability-ms", "1000"], { expectFailure: true });
    assert.equal(report.ready, false);
    assert(report.issues.some((issue) => issue.includes("pending workbook")));
  });
});
