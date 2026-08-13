import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  bumpRevision,
  courseProgress,
  exportCompatibility,
  getRevision,
  insertCheckpoint,
  insertSession,
  openDatabase,
  projectRoot,
  setMetadata,
  setRuntimeState,
  timestampKst,
  todayKst,
  validateDatabase,
  verifyCompatibility,
  withTransaction,
} from "../data/store.mjs";

const runtimeRoot = path.resolve(process.env.NIHONGO_COACH_PROJECT_ROOT || projectRoot);

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2).replaceAll("-", "_");
    const next = argv[index + 1];
    if (next && !next.startsWith("--")) {
      args[key] = next;
      index++;
    } else {
      args[key] = true;
    }
  }
  return args;
}

function normalizeMode(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (["pc", "pc 모드", "pc모드"].includes(normalized)) return "PC 모드";
  if (["mobile", "모바일", "모바일 모드", "모바일모드"].includes(normalized)) return "모바일 모드";
  throw new Error("--mode must be PC or mobile");
}

function numberArg(value, name, { min = 0, max = Number.POSITIVE_INFINITY, nullable = false } = {}) {
  if ((value === undefined || value === "") && nullable) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) throw new Error(`Invalid --${name}: ${value}`);
  return number;
}

function writePendingPayload(payload) {
  const filePath = path.join(runtimeRoot, "data", "workbook-sync-pending.json");
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return filePath;
}

function syncWorkbook(payloadPath) {
  const script = path.resolve(projectRoot, "..", "tools", "nihongo-sheet", "update_learning_workbook.mjs");
  if (!fs.existsSync(script)) throw new Error(`Workbook sync script not found: ${script}`);
  const child = spawnSync(process.execPath, [script, "sync-session", "--payload", payloadPath], {
    cwd: path.dirname(script),
    encoding: "utf8",
    env: { ...process.env, NODE_NO_WARNINGS: "1", NIHONGO_COACH_PROJECT_ROOT: runtimeRoot },
  });
  if (child.status !== 0) throw new Error((child.stderr || child.stdout || `Workbook sync failed with exit ${child.status}`).trim());
  return child.stdout.trim();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.mode || !args.topic) {
    throw new Error("Required: --mode PC|mobile --topic TEXT [--duration N --accuracy 0-100 --strength TEXT --focus-next TEXT --home-review TEXT]");
  }
  const mode = normalizeMode(args.mode);
  const duration = numberArg(args.duration || 0, "duration", { min: 0, max: 600 });
  const accuracy = numberArg(args.accuracy, "accuracy", { min: 0, max: 100, nullable: true });
  const dateTime = args.date_time || timestampKst();
  const date = args.date || dateTime.slice(0, 10) || todayKst();
  const db = openDatabase({ dbPath: args.db });

  try {
    const before = courseProgress(db);
    const planned = {
      date_time_kst: dateTime,
      date,
      environment: mode,
      session_no: before.next_session,
      week: before.current_week,
      topic: args.topic,
      duration_min: duration,
      accuracy_percent: accuracy,
      strength: args.strength || "",
      focus_next: args.focus_next || "",
      home_review: args.home_review || "",
    };

    if (args.dry_run) {
      console.log(JSON.stringify({ ok: true, dry_run: true, planned, db_revision: getRevision(db) }, null, 2));
      return;
    }

    let sessionId;
    let checkpointId;
    let revision;
    withTransaction(db, () => {
      revision = getRevision(db) + 1;
      sessionId = insertSession(db, { ...planned, completed: true, db_revision: revision });
      checkpointId = insertCheckpoint(db, {
        saved_at: dateTime,
        date,
        mode,
        step: Number(args.step || 6),
        label: args.label || `${args.topic} 학습 완료`,
        minutes_spent: duration,
        complete: true,
        session_id: sessionId,
      });
      setRuntimeState(db, "active_session", null);
      setMetadata(db, "last_completed_session_id", String(sessionId));
      setMetadata(db, "last_completed_at", dateTime);
      bumpRevision(db);
    });

    const validation = validateDatabase(db);
    exportCompatibility(db, { root: runtimeRoot });
    const exports = verifyCompatibility(db, { root: runtimeRoot });
    const payload = {
      version: 1,
      db_revision: revision,
      session_id: sessionId,
      session: planned,
      checkpoint_id: checkpointId,
    };
    const payloadPath = args.skip_workbook ? null : writePendingPayload(payload);

    let workbook = { ok: false, skipped: Boolean(args.skip_workbook) };
    if (!args.skip_workbook) {
      try {
        const output = syncWorkbook(payloadPath);
        withTransaction(db, () => {
          setMetadata(db, "workbook_revision", String(revision));
          setMetadata(db, "workbook_exported_at", timestampKst());
        });
        fs.rmSync(payloadPath, { force: true });
        workbook = { ok: true, output };
      } catch (error) {
        workbook = { ok: false, error: error.message, pending_payload: payloadPath };
      }
    }

    const savedSession = db.prepare("SELECT * FROM sessions WHERE id=?").get(sessionId);
    const savedCheckpoint = db.prepare("SELECT * FROM checkpoints WHERE id=?").get(checkpointId);
    const verified = Boolean(savedSession?.completed && savedCheckpoint?.complete && validation.ok && exports.ok);
    const result = {
      ok: verified && (args.skip_workbook || workbook.ok),
      database_saved: verified,
      database_revision: revision,
      session_id: sessionId,
      checkpoint_id: checkpointId,
      exports_saved: exports.ok,
      workbook_saved: workbook.ok,
      workbook,
      next: courseProgress(db),
    };
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 2;
  } finally {
    db.close();
  }
}

try {
  main();
} catch (error) {
  console.error(error.stack || String(error));
  process.exitCode = 1;
}
