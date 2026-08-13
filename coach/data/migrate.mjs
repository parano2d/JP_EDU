import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { seedCards, contentSummary } from "../content/week01-04.mjs";
import {
  addReview,
  bumpRevision,
  defaultSettings,
  exportCompatibility,
  getCard,
  getMetadata,
  insertCheckpoint,
  insertSession,
  openDatabase,
  projectRoot,
  reconcileCourseCompletions,
  saveCard,
  setMetadata,
  setRuntimeState,
  setSettings,
  timestampKst,
  upsertSeedCard,
  validateDatabase,
  verifyCompatibility,
  withTransaction,
} from "./store.mjs";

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

function readJson(filePath, fallback) {
  return fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, "utf8")) : fallback;
}

function parseCsvLine(line) {
  const values = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index++;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      values.push(value);
      value = "";
    } else {
      value += char;
    }
  }
  values.push(value);
  return values;
}

function readCsv(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const lines = fs.readFileSync(filePath, "utf8").trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).filter(Boolean).map((line) => Object.fromEntries(headers.map((key, index) => [key, parseCsvLine(line)[index] ?? ""])));
}

function importLegacyReviews(db, filePath) {
  if (!fs.existsSync(filePath)) return 0;
  let count = 0;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter(Boolean)) {
    const row = JSON.parse(line);
    if (row.id && !getCard(db, row.id)) continue;
    addReview(db, {
      event: row.event || "legacy",
      date: row.date || "2026-07-24",
      card_id: row.id || null,
      rating: row.rating || null,
      error_type: row.error_type || null,
      previous: row.previous,
      next: row.next,
      payload: { legacy: true },
      created_at: row.created_at || `${row.date || "2026-07-24"}T12:00:00+09:00`,
    });
    count++;
  }
  return count;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const sourceRoot = path.resolve(args.source_root || projectRoot);
  const db = openDatabase({ dbPath: args.db });
  let insertedSeed = 0;
  let updatedSeed = 0;
  let importedCards = 0;
  let importedReviews = 0;
  let importedSessions = 0;
  let reconciled = null;

  try {
    withTransaction(db, () => {
      const legacyImported = getMetadata(db, "legacy_imported") === "true";
      const legacyCardsPath = path.join(sourceRoot, "srs", "cards.json");
      const legacy = readJson(legacyCardsPath, { settings: {}, cards: [] });
      setSettings(db, {
        ...(legacy.settings || {}),
        new_vocab_per_day: defaultSettings.new_vocab_per_day,
        new_vocab_floor: defaultSettings.new_vocab_floor,
        new_vocab_max: defaultSettings.new_vocab_max,
        new_kanji_per_day: defaultSettings.new_kanji_per_day,
        new_kanji_floor: defaultSettings.new_kanji_floor,
        new_kanji_max: defaultSettings.new_kanji_max,
        new_grammar_per_day: defaultSettings.new_grammar_per_day,
        review_backlog_soft_limit: defaultSettings.review_backlog_soft_limit,
        review_backlog_hard_limit: defaultSettings.review_backlog_hard_limit,
        total_weeks: defaultSettings.total_weeks,
      });

      if (!legacyImported) {
        for (const card of legacy.cards || []) {
          if (!getCard(db, card.id)) {
            saveCard(db, { ...card, source: card.source || "legacy-json" });
            importedCards++;
          }
        }
      }

      for (const card of seedCards()) {
        const action = upsertSeedCard(db, card);
        if (action === "inserted") insertedSeed++;
        else updatedSeed++;
      }

      for (const sampleId of ["line-error-sample-001", "line-error-sample-002"]) {
        const sample = getCard(db, sampleId);
        if (sample) saveCard(db, { ...sample, suspended: true, source: "sample-disabled" });
      }
      const actualError = getCard(db, "line-error-20260724-001");
      if (actualError && actualError.state === "new") {
        saveCard(db, {
          ...actualError,
          state: "review",
          interval: 1,
          due: "2026-07-27",
          reps: Math.max(1, actualError.reps || 0),
          lapses: Math.max(1, actualError.lapses || 0),
          last_review: "2026-07-24",
          taught_at: actualError.taught_at || "2026-07-24",
          first_test_at: actualError.first_test_at || "2026-07-24",
          last_error_type: actualError.last_error_type || "expression",
          source: "actual-line-error",
        });
      }

      if (!legacyImported) {
        importedReviews = importLegacyReviews(db, path.join(sourceRoot, "srs", "review-log.jsonl"));
        for (const row of readCsv(path.join(sourceRoot, "logs", "progress.csv"))) {
          insertSession(db, {
            date_time_kst: row.date_time_kst || timestampKst(),
            environment: row.environment || "legacy",
            session_no: Number(row.session_no || 0),
            week: Number(row.week || 0),
            topic: row.topic || "기존 학습 기록",
            duration_min: Number(row.duration_min || 0),
            accuracy_percent: row.accuracy_percent === "" ? null : Number(row.accuracy_percent),
            strength: row.strength || "",
            focus_next: row.focus_next || "",
            home_review: row.home_review || "",
            completed: true,
          });
          importedSessions++;
        }

        const legacySession = readJson(path.join(sourceRoot, "navigation", "session-state.json"), {});
        if (legacySession.last_checkpoint) {
          insertCheckpoint(db, legacySession.last_checkpoint);
        }
        setRuntimeState(db, "active_session", legacySession.active_session || null);
        setMetadata(db, "legacy_imported", "true");
        setMetadata(db, "legacy_imported_at", timestampKst());
      }

      setMetadata(db, "content_buffer_weeks", String(contentSummary.weeks));
      setMetadata(db, "content_reviewed_days", String(contentSummary.reviewed_days));
      setMetadata(db, "content_vocab_count", String(contentSummary.vocabulary));
      setMetadata(db, "content_kanji_count", String(contentSummary.kanji));
      setMetadata(db, "content_grammar_count", String(contentSummary.grammar));
      setMetadata(db, "mastery_target_vocabulary", String(contentSummary.target_vocabulary));
      setMetadata(db, "mastery_target_kanji", String(contentSummary.target_kanji));
      setMetadata(db, "mastery_target_grammar", String(contentSummary.target_grammar));
      setMetadata(db, "content_quality_validated", String(
        contentSummary.validation.vocabulary.ok
        && contentSummary.validation.kanji.ok
        && contentSummary.validation.grammar.ok
      ));
      reconciled = reconcileCourseCompletions(db, { mode: "웹앱" });
      bumpRevision(db);
    });

    const validation = validateDatabase(db);
    exportCompatibility(db, { root: sourceRoot, dbPath: args.db });
    const exports = verifyCompatibility(db, { root: sourceRoot });
    console.log(JSON.stringify({
      ok: true,
      database: path.resolve(args.db || path.join(sourceRoot, "data", "nihongo-coach.db")),
      imported_cards: importedCards,
      imported_reviews: importedReviews,
      imported_sessions: importedSessions,
      reconciled_course: reconciled,
      inserted_seed_cards: insertedSeed,
      updated_seed_cards: updatedSeed,
      content: contentSummary,
      validation,
      exports,
    }, null, 2));
  } finally {
    db.close();
  }
}

main();
