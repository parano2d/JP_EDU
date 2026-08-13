import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import {
  getMetadata,
  getRevision,
  validateDatabase,
  verifyCompatibility,
} from "../data/store.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.env.NIHONGO_COACH_PROJECT_ROOT || path.resolve(here, ".."));
const stateDir = path.join(root, "system", "state");
const lastReportPath = path.join(stateDir, "last-readiness.json");
const defaultTicketPath = path.join(stateDir, "shutdown-ticket.json");
const databasePath = path.join(root, "data", "nihongo-coach.db");
const pendingWorkbookPath = path.join(root, "data", "workbook-sync-pending.json");

const criticalRelativePaths = [
  "data/nihongo-coach.db",
  "data/export-manifest.json",
  "learning/handoff.md",
  "logs/progress.csv",
  "srs/cards.json",
  "srs/review-log.jsonl",
  "navigation/session-state.json",
  "N3_100일_학습관리표.xlsx",
];

function parseArgs(argv) {
  const [command = "help", ...rest] = argv;
  const args = { command };
  for (let index = 0; index < rest.length; index++) {
    if (!rest[index].startsWith("--")) continue;
    const key = rest[index].slice(2).replaceAll("-", "_");
    const next = rest[index + 1];
    if (next && !next.startsWith("--")) {
      args[key] = next;
      index++;
    } else {
      args[key] = true;
    }
  }
  return args;
}

function todayKst() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function timestampKst(date = new Date()) {
  return `${new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date).replace(" ", "T")}+09:00`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sha256(filePath) {
  return crypto.createHash("sha256").update(await fs.readFile(filePath)).digest("hex");
}

async function snapshotFiles() {
  const result = {};
  for (const relative of criticalRelativePaths) {
    const absolute = path.join(root, relative);
    const stat = await fs.stat(absolute);
    if (!stat.isFile()) throw new Error(`Critical path is not a file: ${absolute}`);
    result[absolute] = {
      hash: await sha256(absolute),
      size: stat.size,
      modified_at: stat.mtime.toISOString(),
    };
  }
  return result;
}

function compareSnapshots(first, second) {
  return Object.keys(first).filter((file) => !second[file] || first[file].hash !== second[file].hash || first[file].size !== second[file].size);
}

function validateJsonLines(text) {
  const issues = [];
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  for (let index = 0; index < lines.length; index++) {
    try {
      JSON.parse(lines[index]);
    } catch {
      issues.push(`review-log.jsonl line ${index + 1} is not valid JSON`);
    }
  }
  return issues;
}

function handoffField(text, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.match(new RegExp(`^- ${escaped}:\\s*(.+)$`, "m"))?.[1]?.trim() ?? null;
}

async function validateProject(phase, date) {
  const issues = [];
  const warnings = [];
  const [cardsText, reviewLog, sessionText, handoff, progress] = await Promise.all([
    fs.readFile(path.join(root, "srs", "cards.json"), "utf8"),
    fs.readFile(path.join(root, "srs", "review-log.jsonl"), "utf8"),
    fs.readFile(path.join(root, "navigation", "session-state.json"), "utf8"),
    fs.readFile(path.join(root, "learning", "handoff.md"), "utf8"),
    fs.readFile(path.join(root, "logs", "progress.csv"), "utf8"),
  ]);

  let cards;
  let session;
  try {
    cards = JSON.parse(cardsText);
  } catch {
    issues.push("cards.json is not valid JSON");
  }
  try {
    session = JSON.parse(sessionText);
  } catch {
    issues.push("session-state.json is not valid JSON");
  }
  if (cards?.version !== 2 || cards?.source !== "data/nihongo-coach.db" || !Array.isArray(cards?.cards)) {
    issues.push("cards.json is not a version 2 DB-derived export");
  }
  issues.push(...validateJsonLines(reviewLog));

  const expectedHeader = "date_time_kst,environment,session_no,week,topic,duration_min,accuracy_percent,strength,focus_next,home_review";
  if (progress.split(/\r?\n/, 1)[0].trim() !== expectedHeader) issues.push("progress.csv header is invalid");
  const lastUpdated = handoffField(handoff, "마지막 갱신");
  if (!lastUpdated) issues.push("handoff.md has no last-updated field");

  const db = new DatabaseSync(databasePath, { readOnly: true });
  let database;
  let exports;
  let revision = 0;
  let workbookRevision = 0;
  try {
    database = validateDatabase(db);
    revision = getRevision(db);
    workbookRevision = Number(getMetadata(db, "workbook_revision") || 0);
    try {
      exports = verifyCompatibility(db, { root });
    } catch (error) {
      issues.push(`Derived export verification failed: ${error.message}`);
    }
    if (workbookRevision !== revision) issues.push(`Workbook revision ${workbookRevision} does not match DB revision ${revision}`);
  } catch (error) {
    issues.push(`Database validation failed: ${error.message}`);
  } finally {
    db.close();
  }

  try {
    await fs.access(pendingWorkbookPath);
    issues.push("A pending workbook synchronization payload still exists");
  } catch {
    // Absence means there is no unfinished workbook export.
  }

  if (phase === "shutdown") {
    if (!session?.last_checkpoint?.complete) issues.push("The latest navigation checkpoint is not marked complete");
    if (session?.active_session) issues.push("An active learning session is still open");
    if (session?.last_checkpoint?.date !== date) issues.push(`The latest checkpoint is not from ${date}`);
    if (!lastUpdated?.startsWith(date)) issues.push(`handoff.md was not updated on ${date}`);
  } else if (session?.active_session) {
    warnings.push("A previous learning session is still active; navigation must offer resume or new route");
  }

  return {
    issues,
    warnings,
    counts: {
      cards: cards?.cards?.length ?? 0,
      review_log_events: reviewLog.split(/\r?\n/).filter((line) => line.trim()).length,
      progress_sessions: Math.max(0, progress.split(/\r?\n/).filter((line) => line.trim()).length - 1),
      database_revision: revision,
      workbook_revision: workbookRevision,
      exported_files: exports?.files ?? 0,
    },
    database,
  };
}

async function runCheck({ phase, date, stabilityMs }) {
  const first = await snapshotFiles();
  await sleep(stabilityMs);
  const second = await snapshotFiles();
  const validation = await validateProject(phase, date);
  const changed = compareSnapshots(first, second);
  if (changed.length) validation.issues.push(...changed.map((file) => `File changed during stability window: ${file}`));
  return {
    ready: validation.issues.length === 0,
    phase,
    date,
    checked_at: timestampKst(),
    stability_window_ms: stabilityMs,
    project_root: root,
    issues: validation.issues,
    warnings: validation.warnings,
    counts: validation.counts,
    database: validation.database,
    files: Object.fromEntries(Object.entries(second).map(([file, value]) => [file, value.hash])),
  };
}

async function writeJsonAtomic(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${process.pid}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await fs.rename(temp, filePath).catch(async () => {
    await fs.rm(filePath, { force: true });
    await fs.rename(temp, filePath);
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.command === "help") {
    console.log("Commands: check --phase prepare|shutdown [--date YYYY-MM-DD] [--stability-ms N] | issue-ticket --phase shutdown [--date YYYY-MM-DD] [--stability-ms N] [--out PATH]");
    return;
  }
  const phase = String(args.phase || "prepare").toLowerCase();
  if (!new Set(["prepare", "shutdown"]).has(phase)) throw new Error("--phase must be prepare or shutdown");
  const date = String(args.date || todayKst());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("--date must be YYYY-MM-DD");
  const stabilityMs = Number(args.stability_ms ?? 3000);
  if (!Number.isInteger(stabilityMs) || stabilityMs < 1000 || stabilityMs > 30_000) throw new Error("--stability-ms must be 1000..30000");

  const report = await runCheck({ phase, date, stabilityMs });
  await writeJsonAtomic(lastReportPath, report);
  if (args.command === "check") {
    console.log(JSON.stringify(report, null, 2));
    if (!report.ready) process.exitCode = 3;
    return;
  }
  if (args.command === "issue-ticket") {
    if (phase !== "shutdown") throw new Error("Only shutdown tickets are supported");
    if (!report.ready) {
      console.log(JSON.stringify({ ok: false, status: "validation_failed", report }, null, 2));
      process.exitCode = 3;
      return;
    }
    const created = new Date();
    const expires = new Date(created.getTime() + 5 * 60_000);
    const ticket = {
      Ready: true,
      Phase: "shutdown",
      ProjectRoot: root,
      CreatedAt: created.toISOString(),
      ExpiresAt: expires.toISOString(),
      DatabaseRevision: report.counts.database_revision,
      Files: report.files,
    };
    const out = path.resolve(args.out || defaultTicketPath);
    await writeJsonAtomic(out, ticket);
    console.log(JSON.stringify({ ok: true, status: "ticket_issued", ticket_path: out, expires_at: ticket.ExpiresAt, verified_files: Object.keys(ticket.Files).length }, null, 2));
    return;
  }
  throw new Error(`Unknown command: ${args.command}`);
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error.message }, null, 2));
  process.exitCode = 1;
});
