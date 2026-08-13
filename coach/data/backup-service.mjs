import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { openDatabase, timestampKst, validateDatabase } from "./store.mjs";

const autoPrefix = "nihongo-coach-auto-";

function compactStamp(date = new Date()) {
  return date.toISOString().replaceAll(/[-:]/g, "").replace(/\.\d{3}Z$/u, "Z");
}

function safeReason(value = "manual") {
  return String(value).toLowerCase().replaceAll(/[^a-z0-9-]+/g, "-").replaceAll(/^-|-$/g, "").slice(0, 24) || "manual";
}

export function backupDirectory(dbPath) {
  return path.join(path.dirname(path.resolve(dbPath)), "backups");
}

export function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").toUpperCase();
}

export function verifyBackupFile(filePath) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) throw new Error("백업 파일을 찾을 수 없습니다.");
  const db = new DatabaseSync(resolved, { readOnly: true });
  try {
    const integrity = String(db.prepare("PRAGMA integrity_check").get()?.integrity_check || "");
    if (integrity !== "ok") throw new Error(`백업 무결성 검사 실패: ${integrity}`);
    const tableExists = (name) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
    const count = (table) => tableExists(table) ? Number(db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count || 0) : 0;
    const stat = fs.statSync(resolved);
    return {
      ok: true,
      filename: path.basename(resolved),
      path: resolved,
      bytes: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      sha256: sha256File(resolved),
      integrity,
      cards: count("cards"),
      profiles: count("profiles"),
      reviews: count("reviews"),
      sessions: count("sessions"),
    };
  } finally {
    db.close();
  }
}

function pruneAutomaticBackups(directory, keep) {
  const automatic = fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.startsWith(autoPrefix) && entry.name.endsWith(".db"))
    .map((entry) => ({ name: entry.name, modified: fs.statSync(path.join(directory, entry.name)).mtimeMs }))
    .sort((left, right) => right.modified - left.modified);
  for (const stale of automatic.slice(Math.max(1, Number(keep) || 12))) {
    fs.rmSync(path.join(directory, stale.name), { force: true });
  }
}

export function createVerifiedBackup(dbPath, { reason = "manual", keep = 12 } = {}) {
  const source = path.resolve(dbPath);
  const directory = backupDirectory(source);
  fs.mkdirSync(directory, { recursive: true });
  const target = path.join(directory, `${autoPrefix}${safeReason(reason)}-${compactStamp()}.db`);
  const db = openDatabase({ dbPath: source });
  try {
    validateDatabase(db);
    const escapedTarget = target.replaceAll("'", "''");
    db.exec(`VACUUM INTO '${escapedTarget}'`);
  } finally {
    db.close();
  }
  const verified = verifyBackupFile(target);
  pruneAutomaticBackups(directory, keep);
  return { ...verified, reason: safeReason(reason), createdAt: timestampKst() };
}

export function ensureDailyBackup(dbPath) {
  const directory = backupDirectory(dbPath);
  fs.mkdirSync(directory, { recursive: true });
  const today = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const existing = fs.readdirSync(directory).find((name) => name.startsWith(`${autoPrefix}startup-${today}`) && name.endsWith(".db"));
  return existing ? verifyBackupFile(path.join(directory, existing)) : createVerifiedBackup(dbPath, { reason: `startup-${today}` });
}

export function listBackups(dbPath) {
  const directory = backupDirectory(dbPath);
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".db"))
    .map((entry) => {
      try { return verifyBackupFile(path.join(directory, entry.name)); }
      catch (error) { return { ok: false, filename: entry.name, error: error.message }; }
    })
    .sort((left, right) => String(right.modifiedAt || "").localeCompare(String(left.modifiedAt || "")));
}

export function restoreVerifiedBackup(dbPath, filename) {
  const target = path.resolve(dbPath);
  const directory = path.resolve(backupDirectory(target));
  const source = path.resolve(directory, path.basename(String(filename || "")));
  if (path.dirname(source) !== directory) throw new Error("복원할 백업 경로가 올바르지 않습니다.");
  const sourceCheck = verifyBackupFile(source);
  const safetyBackup = createVerifiedBackup(target, { reason: "before-restore" });
  const temporary = `${target}.${process.pid}.restore.tmp`;
  fs.copyFileSync(source, temporary);
  verifyBackupFile(temporary);
  fs.copyFileSync(temporary, target);
  fs.rmSync(temporary, { force: true });
  fs.rmSync(`${target}-wal`, { force: true });
  fs.rmSync(`${target}-shm`, { force: true });
  const restored = verifyBackupFile(target);
  return { ok: true, source: sourceCheck, safetyBackup, restored };
}
