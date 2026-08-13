import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(here, "..");
export const defaultDbPath = path.join(here, "nihongo-coach.db");

export const defaultSettings = Object.freeze({
  timezone: "Asia/Seoul",
  study_days: [1, 2, 3, 4, 5],
  new_vocab_per_day: 40,
  new_vocab_floor: 20,
  new_vocab_max: 48,
  new_kanji_per_day: 10,
  new_kanji_floor: 5,
  new_kanji_max: 12,
  new_grammar_per_day: 2,
  friday_new_line_errors: 5,
  same_session_retry_gap: 5,
  vocabulary_reading_gap: 5,
  vocabulary_meaning_gap: 7,
  vocabulary_form_gap: 10,
  vocabulary_closing_gap_percent: 40,
  mixed_queue_max_streak: 2,
  desired_retention: 0.9,
  fsrs_maximum_interval: 3650,
  same_day_retry_limit: 2,
  review_backlog_soft_limit: 120,
  review_backlog_hard_limit: 200,
  adaptive_accuracy_window: 5,
  adaptive_expand_min_sessions: 3,
  adaptive_expand_accuracy: 85,
  course_start: "2026-07-27",
  total_weeks: 20,
  sessions_per_week: 5,
});

export const defaultProfile = Object.freeze({
  name: "연구원",
  goal: "JLPT N3 · 100일 1회독",
  focus: "어휘·한자·문법",
});

export function todayKst(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function timestampKst(now = new Date()) {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(now);
  return `${parts.replace(" ", "T")}+09:00`;
}

function json(value) {
  return JSON.stringify(value ?? null);
}

function parseJson(value, fallback = null) {
  if (value === null || value === undefined || value === "") return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function resolveDbPath(explicitPath) {
  return path.resolve(explicitPath || process.env.NIHONGO_COACH_DB_PATH || defaultDbPath);
}

export function openDatabase(options = {}) {
  const dbPath = resolveDbPath(options.dbPath);
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA synchronous = FULL");
  db.exec("PRAGMA busy_timeout = 5000");
  initializeSchema(db);
  return db;
}

export function initializeSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cards (
      id TEXT PRIMARY KEY,
      deck TEXT NOT NULL CHECK (deck IN ('vocabulary','kanji','grammar','line_error')),
      card_type TEXT NOT NULL,
      front TEXT NOT NULL,
      back TEXT NOT NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      state TEXT NOT NULL CHECK (state IN ('new','learning','review','relearning')),
      interval REAL NOT NULL DEFAULT 0 CHECK (interval >= 0),
      ease REAL NOT NULL DEFAULT 2.5 CHECK (ease >= 1.3 AND ease <= 3.5),
      due TEXT NOT NULL,
      reps INTEGER NOT NULL DEFAULT 0 CHECK (reps >= 0),
      lapses INTEGER NOT NULL DEFAULT 0 CHECK (lapses >= 0),
      last_review TEXT,
      taught_at TEXT,
      first_test_at TEXT,
      last_error_type TEXT,
      created TEXT NOT NULL,
      suspended INTEGER NOT NULL DEFAULT 0 CHECK (suspended IN (0,1)),
      source TEXT NOT NULL DEFAULT 'legacy'
    );
    CREATE INDEX IF NOT EXISTS idx_cards_due_state ON cards(suspended, due, state, deck);
    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event TEXT NOT NULL,
      date TEXT NOT NULL,
      card_id TEXT,
      rating TEXT,
      error_type TEXT,
      previous_json TEXT,
      next_json TEXT,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      memory_skill TEXT,
      scheduler TEXT NOT NULL DEFAULT 'legacy',
      response_confidence TEXT,
      FOREIGN KEY(card_id) REFERENCES cards(id)
    );
    CREATE INDEX IF NOT EXISTS idx_reviews_card_date ON reviews(card_id, date);
    CREATE TABLE IF NOT EXISTS errors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id TEXT NOT NULL,
      review_id INTEGER,
      error_type TEXT NOT NULL,
      identified_at TEXT NOT NULL,
      resolved_at TEXT,
      note TEXT,
      FOREIGN KEY(card_id) REFERENCES cards(id),
      FOREIGN KEY(review_id) REFERENCES reviews(id)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date_time_kst TEXT NOT NULL,
      environment TEXT NOT NULL,
      session_no INTEGER NOT NULL,
      week INTEGER NOT NULL,
      topic TEXT NOT NULL,
      duration_min INTEGER NOT NULL DEFAULT 0,
      accuracy_percent REAL,
      strength TEXT,
      focus_next TEXT,
      home_review TEXT,
      completed INTEGER NOT NULL DEFAULT 1 CHECK (completed IN (0,1)),
      db_revision INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_completed ON sessions(completed, session_no);
    CREATE TABLE IF NOT EXISTS checkpoints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      saved_at TEXT NOT NULL,
      date TEXT NOT NULL,
      mode TEXT NOT NULL,
      step INTEGER NOT NULL,
      label TEXT NOT NULL,
      minutes_spent INTEGER NOT NULL DEFAULT 0,
      complete INTEGER NOT NULL DEFAULT 0 CHECK (complete IN (0,1)),
      session_id INTEGER,
      FOREIGN KEY(session_id) REFERENCES sessions(id)
    );
    CREATE TABLE IF NOT EXISTS runtime_state (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS word_usage_profiles (
      card_id TEXT PRIMARY KEY,
      pos_code TEXT NOT NULL,
      morphology_class TEXT NOT NULL,
      usage_kind TEXT NOT NULL,
      raw_pos_json TEXT NOT NULL DEFAULT '[]',
      guide_json TEXT NOT NULL,
      exception_code TEXT,
      source TEXT NOT NULL,
      review_status TEXT NOT NULL,
      reviewed_at TEXT,
      FOREIGN KEY(card_id) REFERENCES cards(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_word_usage_review ON word_usage_profiles(review_status,pos_code);
    CREATE TABLE IF NOT EXISTS vocabulary_test_facets (
      card_id TEXT NOT NULL,
      facet TEXT NOT NULL CHECK (facet IN ('reading','meaning','form')),
      status TEXT NOT NULL CHECK (status IN ('locked','pending','relearning','passed')),
      anchor_review_id INTEGER,
      required_gap INTEGER NOT NULL DEFAULT 0 CHECK (required_gap >= 0),
      rating TEXT,
      attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
      passed_at TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(card_id,facet),
      FOREIGN KEY(card_id) REFERENCES cards(id) ON DELETE CASCADE,
      FOREIGN KEY(anchor_review_id) REFERENCES reviews(id)
    );
    CREATE INDEX IF NOT EXISTS idx_vocabulary_test_facets_status ON vocabulary_test_facets(status,facet);
  `);
  if (!getMetadata(db, "settings")) setMetadata(db, "settings", json(defaultSettings));
  ensureProfileSchema(db);
  const cardsSchema = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='cards'").get()?.sql || "";
  if (!cardsSchema.includes("'kanji'")) {
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE cards_new (
        id TEXT PRIMARY KEY,
        deck TEXT NOT NULL CHECK (deck IN ('vocabulary','kanji','grammar','line_error')),
        card_type TEXT NOT NULL,
        front TEXT NOT NULL,
        back TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        state TEXT NOT NULL CHECK (state IN ('new','learning','review','relearning')),
        interval REAL NOT NULL DEFAULT 0 CHECK (interval >= 0),
        ease REAL NOT NULL DEFAULT 2.5 CHECK (ease >= 1.3 AND ease <= 3.5),
        due TEXT NOT NULL,
        reps INTEGER NOT NULL DEFAULT 0 CHECK (reps >= 0),
        lapses INTEGER NOT NULL DEFAULT 0 CHECK (lapses >= 0),
        last_review TEXT,
        taught_at TEXT,
        first_test_at TEXT,
        last_error_type TEXT,
        created TEXT NOT NULL,
        suspended INTEGER NOT NULL DEFAULT 0 CHECK (suspended IN (0,1)),
        source TEXT NOT NULL DEFAULT 'legacy'
      );
      INSERT INTO cards_new SELECT * FROM cards;
      DROP TABLE cards;
      ALTER TABLE cards_new RENAME TO cards;
      CREATE INDEX idx_cards_due_state ON cards(suspended, due, state, deck);
      COMMIT;
    `);
    db.exec("PRAGMA foreign_keys = ON");
  }
  setMetadata(db, "schema_version", "9");
  setMetadata(db, "app_version", "1.2.0");
  if (!getMetadata(db, "db_revision")) setMetadata(db, "db_revision", "0");
}

function tableHasColumn(db, table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((row) => row.name === column);
}

function ensureProfileSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      goal TEXT NOT NULL,
      focus TEXT NOT NULL,
      settings_json TEXT NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_used_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS profile_card_states (
      profile_id INTEGER NOT NULL,
      card_id TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('new','learning','review','relearning')),
      interval REAL NOT NULL DEFAULT 0 CHECK (interval >= 0),
      ease REAL NOT NULL DEFAULT 2.5 CHECK (ease >= 1.3 AND ease <= 3.5),
      due TEXT NOT NULL,
      reps INTEGER NOT NULL DEFAULT 0 CHECK (reps >= 0),
      lapses INTEGER NOT NULL DEFAULT 0 CHECK (lapses >= 0),
      last_review TEXT,
      taught_at TEXT,
      first_test_at TEXT,
      last_error_type TEXT,
      suspended INTEGER NOT NULL DEFAULT 0 CHECK (suspended IN (0,1)),
      PRIMARY KEY(profile_id,card_id),
      FOREIGN KEY(profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
      FOREIGN KEY(card_id) REFERENCES cards(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS memory_states (
      profile_id INTEGER NOT NULL,
      card_id TEXT NOT NULL,
      skill TEXT NOT NULL,
      fsrs_state INTEGER NOT NULL DEFAULT 0 CHECK(fsrs_state BETWEEN 0 AND 3),
      due_at TEXT NOT NULL,
      stability REAL NOT NULL DEFAULT 0 CHECK(stability >= 0),
      difficulty REAL NOT NULL DEFAULT 0 CHECK(difficulty >= 0),
      elapsed_days INTEGER NOT NULL DEFAULT 0 CHECK(elapsed_days >= 0),
      scheduled_days INTEGER NOT NULL DEFAULT 0 CHECK(scheduled_days >= 0),
      learning_steps INTEGER NOT NULL DEFAULT 0 CHECK(learning_steps >= 0),
      reps INTEGER NOT NULL DEFAULT 0 CHECK(reps >= 0),
      lapses INTEGER NOT NULL DEFAULT 0 CHECK(lapses >= 0),
      last_review_at TEXT,
      confirmed_successes INTEGER NOT NULL DEFAULT 0 CHECK(confirmed_successes >= 0),
      provisional INTEGER NOT NULL DEFAULT 1 CHECK(provisional IN (0,1)),
      bootstrap INTEGER NOT NULL DEFAULT 1 CHECK(bootstrap IN (0,1)),
      scheduler_version TEXT NOT NULL DEFAULT 'legacy-bootstrap',
      legacy_due TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(profile_id,card_id,skill),
      FOREIGN KEY(profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
      FOREIGN KEY(card_id) REFERENCES cards(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS text_assessment_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id INTEGER NOT NULL,
      assessment_id TEXT NOT NULL,
      score INTEGER NOT NULL CHECK(score >= 0),
      total INTEGER NOT NULL CHECK(total > 0),
      answers_json TEXT NOT NULL DEFAULT '{}',
      completed_at TEXT NOT NULL,
      FOREIGN KEY(profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS foundation_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id INTEGER NOT NULL,
      module_id TEXT NOT NULL,
      set_id TEXT NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('full','weak')),
      total INTEGER NOT NULL CHECK(total > 0),
      correct INTEGER NOT NULL CHECK(correct >= 0 AND correct <= total),
      accuracy REAL NOT NULL CHECK(accuracy >= 0 AND accuracy <= 100),
      completed_at TEXT NOT NULL,
      FOREIGN KEY(profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS foundation_item_results (
      attempt_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      response TEXT NOT NULL DEFAULT '',
      correct INTEGER NOT NULL CHECK(correct IN (0,1)),
      elapsed_ms INTEGER NOT NULL DEFAULT 0 CHECK(elapsed_ms >= 0),
      PRIMARY KEY(attempt_id,item_id),
      FOREIGN KEY(attempt_id) REFERENCES foundation_attempts(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS practical_expression_progress (
      profile_id INTEGER NOT NULL,
      expression_id TEXT NOT NULL,
      viewed_count INTEGER NOT NULL DEFAULT 0 CHECK(viewed_count >= 0),
      learned_at TEXT,
      test_attempts INTEGER NOT NULL DEFAULT 0 CHECK(test_attempts >= 0),
      correct_count INTEGER NOT NULL DEFAULT 0 CHECK(correct_count >= 0 AND correct_count <= test_attempts),
      last_correct INTEGER CHECK(last_correct IS NULL OR last_correct IN (0,1)),
      updated_at TEXT NOT NULL,
      PRIMARY KEY(profile_id,expression_id),
      FOREIGN KEY(profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS practical_exam_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id INTEGER NOT NULL,
      exam_id TEXT NOT NULL,
      difficulty TEXT NOT NULL CHECK(difficulty IN ('low','medium','high')),
      score INTEGER NOT NULL CHECK(score >= 0),
      total INTEGER NOT NULL CHECK(total > 0),
      accuracy REAL NOT NULL CHECK(accuracy >= 0 AND accuracy <= 100),
      passed INTEGER NOT NULL CHECK(passed IN (0,1)),
      answers_json TEXT NOT NULL DEFAULT '{}',
      completed_at TEXT NOT NULL,
      FOREIGN KEY(profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS practical_exam_item_results (
      attempt_id INTEGER NOT NULL,
      question_id TEXT NOT NULL,
      expression_id TEXT NOT NULL,
      response TEXT NOT NULL DEFAULT '',
      correct INTEGER NOT NULL CHECK(correct IN (0,1)),
      PRIMARY KEY(attempt_id,question_id),
      FOREIGN KEY(attempt_id) REFERENCES practical_exam_attempts(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_profile_card_due ON profile_card_states(profile_id,suspended,due,state);
    CREATE INDEX IF NOT EXISTS idx_memory_due ON memory_states(profile_id,due_at,card_id,skill);
    CREATE INDEX IF NOT EXISTS idx_assessment_profile_completed ON text_assessment_attempts(profile_id,completed_at);
    CREATE INDEX IF NOT EXISTS idx_foundation_profile_scope ON foundation_attempts(profile_id,module_id,set_id,id DESC);
    CREATE INDEX IF NOT EXISTS idx_foundation_result_correct ON foundation_item_results(attempt_id,correct);
    CREATE INDEX IF NOT EXISTS idx_practical_progress_profile ON practical_expression_progress(profile_id,last_correct,updated_at);
    CREATE INDEX IF NOT EXISTS idx_practical_attempt_profile ON practical_exam_attempts(profile_id,difficulty,id DESC);
    CREATE INDEX IF NOT EXISTS idx_practical_result_expression ON practical_exam_item_results(expression_id,correct);
  `);

  let profile = db.prepare("SELECT * FROM profiles ORDER BY id LIMIT 1").get();
  if (!profile) {
    const now = timestampKst();
    const settings = getMetadata(db, "settings") || json(defaultSettings);
    const result = db.prepare(`
      INSERT INTO profiles(name,goal,focus,settings_json,archived,created_at,updated_at,last_used_at)
      VALUES(?,?,?,?,0,?,?,?)
    `).run(defaultProfile.name, defaultProfile.goal, defaultProfile.focus, settings, now, now, now);
    profile = db.prepare("SELECT * FROM profiles WHERE id=?").get(Number(result.lastInsertRowid));
  }
  const activeProfileId = Number(getMetadata(db, "active_profile_id") || profile.id);
  setMetadata(db, "active_profile_id", String(activeProfileId));

  db.prepare(`
    INSERT OR IGNORE INTO profile_card_states(
      profile_id,card_id,state,interval,ease,due,reps,lapses,last_review,taught_at,
      first_test_at,last_error_type,suspended
    )
    SELECT ?,id,state,interval,ease,due,reps,lapses,last_review,taught_at,
      first_test_at,last_error_type,suspended
    FROM cards
  `).run(profile.id);

  for (const table of ["reviews", "errors", "sessions", "checkpoints"]) {
    if (!tableHasColumn(db, table, "profile_id")) db.exec(`ALTER TABLE ${table} ADD COLUMN profile_id INTEGER NOT NULL DEFAULT ${profile.id}`);
  }
  if (!tableHasColumn(db, "reviews", "memory_skill")) db.exec("ALTER TABLE reviews ADD COLUMN memory_skill TEXT");
  if (!tableHasColumn(db, "reviews", "scheduler")) db.exec("ALTER TABLE reviews ADD COLUMN scheduler TEXT NOT NULL DEFAULT 'legacy'");
  if (!tableHasColumn(db, "reviews", "response_confidence")) db.exec("ALTER TABLE reviews ADD COLUMN response_confidence TEXT");
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_reviews_profile_card_date ON reviews(profile_id,card_id,date);
    CREATE INDEX IF NOT EXISTS idx_errors_profile_resolved ON errors(profile_id,resolved_at,card_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_profile_completed ON sessions(profile_id,completed,session_no);
    CREATE INDEX IF NOT EXISTS idx_checkpoints_profile_saved ON checkpoints(profile_id,saved_at);
  `);

  if (!tableHasColumn(db, "vocabulary_test_facets", "profile_id")) {
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE vocabulary_test_facets RENAME TO vocabulary_test_facets_legacy;
      DROP INDEX IF EXISTS idx_vocabulary_test_facets_status;
      CREATE TABLE vocabulary_test_facets (
        profile_id INTEGER NOT NULL,
        card_id TEXT NOT NULL,
        facet TEXT NOT NULL CHECK (facet IN ('reading','meaning','form')),
        status TEXT NOT NULL CHECK (status IN ('locked','pending','relearning','passed')),
        anchor_review_id INTEGER,
        required_gap INTEGER NOT NULL DEFAULT 0 CHECK (required_gap >= 0),
        rating TEXT,
        attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        passed_at TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(profile_id,card_id,facet),
        FOREIGN KEY(profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
        FOREIGN KEY(card_id) REFERENCES cards(id) ON DELETE CASCADE,
        FOREIGN KEY(anchor_review_id) REFERENCES reviews(id)
      );
      INSERT INTO vocabulary_test_facets(
        profile_id,card_id,facet,status,anchor_review_id,required_gap,rating,attempts,passed_at,updated_at
      )
      SELECT ${profile.id},card_id,facet,status,anchor_review_id,required_gap,rating,attempts,passed_at,updated_at
      FROM vocabulary_test_facets_legacy;
      DROP TABLE vocabulary_test_facets_legacy;
      CREATE INDEX idx_vocabulary_test_facets_status ON vocabulary_test_facets(profile_id,status,facet);
      COMMIT;
    `);
    db.exec("PRAGMA foreign_keys = ON");
  }

  if (!tableHasColumn(db, "runtime_state", "profile_id")) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE runtime_state RENAME TO runtime_state_legacy;
      CREATE TABLE runtime_state (
        profile_id INTEGER NOT NULL,
        key TEXT NOT NULL,
        value_json TEXT NOT NULL,
        PRIMARY KEY(profile_id,key),
        FOREIGN KEY(profile_id) REFERENCES profiles(id) ON DELETE CASCADE
      );
      INSERT INTO runtime_state(profile_id,key,value_json)
      SELECT ${profile.id},key,value_json FROM runtime_state_legacy;
      DROP TABLE runtime_state_legacy;
      COMMIT;
    `);
  }

  // 기존 복습일은 한 번 보존하고, 다음 실제 평가부터 FSRS가 상태를 인수합니다.
  // 어휘는 읽기·뜻·표기를 독립 기억으로, 나머지는 기존 복합 기억으로 이행합니다.
  db.prepare(`
    INSERT OR IGNORE INTO memory_states(
      profile_id,card_id,skill,fsrs_state,due_at,stability,difficulty,elapsed_days,
      scheduled_days,learning_steps,reps,lapses,last_review_at,confirmed_successes,
      provisional,bootstrap,scheduler_version,legacy_due,updated_at
    )
    SELECT s.profile_id,s.card_id,f.facet,
      CASE WHEN s.state='relearning' THEN 3 ELSE 0 END,
      s.due || 'T03:00:00.000Z',0,0,0,CAST(MAX(0,s.interval) AS INTEGER),0,
      s.reps,s.lapses,
      CASE WHEN s.last_review IS NULL THEN NULL ELSE s.last_review || 'T03:00:00.000Z' END,
      1,1,1,'legacy-bootstrap',s.due,?
    FROM profile_card_states s
    JOIN cards c ON c.id=s.card_id AND c.deck='vocabulary'
    JOIN vocabulary_test_facets f ON f.profile_id=s.profile_id AND f.card_id=s.card_id AND f.status='passed'
    WHERE s.state IN ('review','relearning')
  `).run(timestampKst());
  db.prepare(`
    INSERT OR IGNORE INTO memory_states(
      profile_id,card_id,skill,fsrs_state,due_at,stability,difficulty,elapsed_days,
      scheduled_days,learning_steps,reps,lapses,last_review_at,confirmed_successes,
      provisional,bootstrap,scheduler_version,legacy_due,updated_at
    )
    SELECT s.profile_id,s.card_id,'composite',
      CASE WHEN s.state='relearning' THEN 3 ELSE 0 END,
      s.due || 'T03:00:00.000Z',0,0,0,CAST(MAX(0,s.interval) AS INTEGER),0,
      s.reps,s.lapses,
      CASE WHEN s.last_review IS NULL THEN NULL ELSE s.last_review || 'T03:00:00.000Z' END,
      1,1,1,'legacy-bootstrap',s.due,?
    FROM profile_card_states s
    JOIN cards c ON c.id=s.card_id AND c.deck<>'vocabulary'
    WHERE s.state IN ('review','relearning')
  `).run(timestampKst());
}

export function withTransaction(db, callback) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = callback();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // The original error is more useful than a rollback error.
    }
    throw error;
  }
}

export function getMetadata(db, key) {
  return db.prepare("SELECT value FROM metadata WHERE key = ?").get(key)?.value ?? null;
}

export function setMetadata(db, key, value) {
  db.prepare(`
    INSERT INTO metadata(key, value) VALUES(?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, String(value));
}

export function getRevision(db) {
  return Number(getMetadata(db, "db_revision") || 0);
}

export function bumpRevision(db) {
  const revision = getRevision(db) + 1;
  setMetadata(db, "db_revision", String(revision));
  setMetadata(db, "updated_at", timestampKst());
  return revision;
}

function cleanProfileInput(profile = {}) {
  return {
    name: String(profile.name || defaultProfile.name).trim().slice(0, 20) || defaultProfile.name,
    goal: String(profile.goal || defaultProfile.goal).trim().slice(0, 50) || defaultProfile.goal,
    focus: String(profile.focus || defaultProfile.focus).trim().slice(0, 50) || defaultProfile.focus,
  };
}

function rowToProfile(row) {
  if (!row) return null;
  const settings = { ...defaultSettings, ...parseJson(row.settings_json, {}) };
  return {
    id: Number(row.id),
    name: row.name,
    goal: row.goal,
    focus: row.focus,
    courseStart: settings.course_start,
    dailyVocabulary: settings.new_vocab_per_day,
    dailyKanji: settings.new_kanji_per_day,
    archived: Boolean(row.archived),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastUsedAt: row.last_used_at,
  };
}

export function getActiveProfileId(db) {
  const requested = Number(process.env.NIHONGO_COACH_PROFILE_ID || getMetadata(db, "active_profile_id") || 0);
  const active = requested && db.prepare("SELECT id FROM profiles WHERE id=? AND archived=0").get(requested);
  if (active) return Number(active.id);
  const fallback = db.prepare("SELECT id FROM profiles WHERE archived=0 ORDER BY last_used_at DESC,id LIMIT 1").get();
  if (!fallback) throw new Error("활성 학습 프로필이 없습니다.");
  setMetadata(db, "active_profile_id", String(fallback.id));
  return Number(fallback.id);
}

export function getProfile(db, profileId = getActiveProfileId(db)) {
  return rowToProfile(db.prepare("SELECT * FROM profiles WHERE id=?").get(Number(profileId)));
}

export function listProfiles(db, { includeArchived = false } = {}) {
  const rows = db.prepare(`
    SELECT p.*,
      SUM(CASE WHEN s.first_test_at IS NOT NULL THEN 1 ELSE 0 END) AS tested_cards,
      SUM(CASE WHEN s.state='relearning' THEN 1 ELSE 0 END) AS relearning_cards
    FROM profiles p
    LEFT JOIN profile_card_states s ON s.profile_id=p.id
    ${includeArchived ? "" : "WHERE p.archived=0"}
    GROUP BY p.id
    ORDER BY p.archived,p.last_used_at DESC,p.id
  `).all();
  return rows.map((row) => ({
    ...rowToProfile(row),
    testedCards: Number(row.tested_cards || 0),
    relearningCards: Number(row.relearning_cards || 0),
  }));
}

export function createProfile(db, input = {}) {
  const clean = cleanProfileInput(input);
  const now = timestampKst();
  const settings = {
    ...defaultSettings,
    course_start: String(input.courseStart || todayKst()),
    new_vocab_per_day: Number(input.dailyVocabulary || defaultSettings.new_vocab_per_day),
    new_kanji_per_day: Number(input.dailyKanji || defaultSettings.new_kanji_per_day),
  };
  settings.new_vocab_floor = Math.min(settings.new_vocab_floor, settings.new_vocab_per_day);
  settings.new_vocab_max = Math.max(settings.new_vocab_max, settings.new_vocab_per_day);
  settings.new_kanji_floor = Math.min(settings.new_kanji_floor, settings.new_kanji_per_day);
  settings.new_kanji_max = Math.max(settings.new_kanji_max, settings.new_kanji_per_day);
  validateSettings(settings);
  let profileId;
  withTransaction(db, () => {
    const result = db.prepare(`
      INSERT INTO profiles(name,goal,focus,settings_json,archived,created_at,updated_at,last_used_at)
      VALUES(?,?,?,?,0,?,?,?)
    `).run(clean.name, clean.goal, clean.focus, json(settings), now, now, now);
    profileId = Number(result.lastInsertRowid);
    db.prepare(`
      INSERT INTO profile_card_states(
        profile_id,card_id,state,interval,ease,due,reps,lapses,last_review,taught_at,
        first_test_at,last_error_type,suspended
      )
      SELECT ?,id,'new',0,2.5,?,0,0,NULL,NULL,NULL,NULL,suspended
      FROM cards
      WHERE NOT (deck='line_error' AND source='actual-line-error')
    `).run(profileId, settings.course_start);
    for (const facet of vocabularyFacetOrder) {
      db.prepare(`
        INSERT INTO vocabulary_test_facets(
          profile_id,card_id,facet,status,anchor_review_id,required_gap,rating,attempts,passed_at,updated_at
        )
        SELECT ?,c.id,?,'locked',NULL,?,NULL,0,NULL,?
        FROM cards c JOIN profile_card_states s ON s.card_id=c.id AND s.profile_id=?
        WHERE c.deck='vocabulary'
      `).run(profileId, facet, vocabularyFacetGap(settings, facet), now, profileId);
    }
    bumpRevision(db);
  });
  return getProfile(db, profileId);
}

export function updateProfile(db, profileId, input = {}) {
  const existing = db.prepare("SELECT * FROM profiles WHERE id=?").get(Number(profileId));
  if (!existing) throw new Error("프로필을 찾을 수 없습니다.");
  const clean = cleanProfileInput({ ...existing, ...input });
  const settings = { ...defaultSettings, ...parseJson(existing.settings_json, {}) };
  if (input.courseStart) settings.course_start = String(input.courseStart);
  if (input.dailyVocabulary !== undefined) settings.new_vocab_per_day = Number(input.dailyVocabulary);
  if (input.dailyKanji !== undefined) settings.new_kanji_per_day = Number(input.dailyKanji);
  settings.new_vocab_floor = Math.min(settings.new_vocab_floor, settings.new_vocab_per_day);
  settings.new_vocab_max = Math.max(settings.new_vocab_max, settings.new_vocab_per_day);
  settings.new_kanji_floor = Math.min(settings.new_kanji_floor, settings.new_kanji_per_day);
  settings.new_kanji_max = Math.max(settings.new_kanji_max, settings.new_kanji_per_day);
  validateSettings(settings);
  db.prepare(`
    UPDATE profiles SET name=?,goal=?,focus=?,settings_json=?,updated_at=? WHERE id=?
  `).run(clean.name, clean.goal, clean.focus, json(settings), timestampKst(), Number(profileId));
  bumpRevision(db);
  return getProfile(db, profileId);
}

export function switchProfile(db, profileId) {
  const profile = db.prepare("SELECT * FROM profiles WHERE id=? AND archived=0").get(Number(profileId));
  if (!profile) throw new Error("전환할 프로필을 찾을 수 없습니다.");
  const now = timestampKst();
  setMetadata(db, "active_profile_id", String(profile.id));
  setMetadata(db, "settings", profile.settings_json);
  db.prepare("UPDATE profiles SET last_used_at=?,updated_at=? WHERE id=?").run(now, now, profile.id);
  bumpRevision(db);
  return rowToProfile({ ...profile, last_used_at: now, updated_at: now });
}

export function archiveProfile(db, profileId) {
  const id = Number(profileId);
  const activeProfiles = Number(db.prepare("SELECT COUNT(*) AS count FROM profiles WHERE archived=0").get().count);
  if (activeProfiles <= 1) throw new Error("마지막 프로필은 보관할 수 없습니다.");
  if (!db.prepare("SELECT id FROM profiles WHERE id=? AND archived=0").get(id)) throw new Error("프로필을 찾을 수 없습니다.");
  const wasActive = Number(getMetadata(db, "active_profile_id") || 0) === id;
  db.prepare("UPDATE profiles SET archived=1,updated_at=? WHERE id=?").run(timestampKst(), id);
  if (wasActive) {
    const next = db.prepare("SELECT id,settings_json FROM profiles WHERE archived=0 ORDER BY last_used_at DESC,id LIMIT 1").get();
    setMetadata(db, "active_profile_id", String(next.id));
    setMetadata(db, "settings", next.settings_json);
    db.prepare("UPDATE profiles SET last_used_at=?,updated_at=? WHERE id=?").run(timestampKst(), timestampKst(), next.id);
  }
  bumpRevision(db);
  return listProfiles(db, { includeArchived: true });
}

export function listFoundationAttempts(db, profileId = getActiveProfileId(db)) {
  return db.prepare(`
    SELECT a.id,a.module_id,a.set_id,a.mode,a.total,a.correct,a.accuracy,a.completed_at,
      SUM(CASE WHEN r.correct=0 THEN 1 ELSE 0 END) AS weak_count
    FROM foundation_attempts a
    LEFT JOIN foundation_item_results r ON r.attempt_id=a.id
    WHERE a.profile_id=?
    GROUP BY a.id
    ORDER BY a.id DESC
  `).all(Number(profileId)).map((row) => ({
    id: Number(row.id),
    moduleId: row.module_id,
    setId: row.set_id,
    mode: row.mode,
    total: Number(row.total),
    correct: Number(row.correct),
    accuracy: Number(row.accuracy),
    weakCount: Number(row.weak_count || 0),
    completedAt: row.completed_at,
  }));
}

export function getFoundationWeakItemIds(db, moduleId, setId, profileId = getActiveProfileId(db)) {
  const attempt = db.prepare(`
    SELECT id FROM foundation_attempts
    WHERE profile_id=? AND module_id=? AND set_id=?
    ORDER BY id DESC LIMIT 1
  `).get(Number(profileId), String(moduleId), String(setId));
  if (!attempt) return [];
  return db.prepare(`
    SELECT item_id FROM foundation_item_results
    WHERE attempt_id=? AND correct=0 ORDER BY rowid
  `).all(Number(attempt.id)).map((row) => row.item_id);
}

export function saveFoundationAttempt(db, result, mode = "full", profileId = getActiveProfileId(db)) {
  if (!result || !Array.isArray(result.details) || !result.details.length) throw new Error("저장할 기초 암기 결과가 없습니다.");
  if (!['full', 'weak'].includes(mode)) throw new Error("지원하지 않는 기초 암기 시험 방식입니다.");
  const completedAt = timestampKst();
  let attemptId = 0;
  withTransaction(db, () => {
    const saved = db.prepare(`
      INSERT INTO foundation_attempts(profile_id,module_id,set_id,mode,total,correct,accuracy,completed_at)
      VALUES(?,?,?,?,?,?,?,?)
    `).run(
      Number(profileId), String(result.moduleId), String(result.setId), mode,
      Number(result.total), Number(result.correct), Number(result.accuracy), completedAt,
    );
    attemptId = Number(saved.lastInsertRowid);
    const insertResult = db.prepare(`
      INSERT INTO foundation_item_results(attempt_id,item_id,response,correct,elapsed_ms)
      VALUES(?,?,?,?,?)
    `);
    for (const detail of result.details) {
      insertResult.run(
        attemptId, String(detail.itemId), String(detail.response || ""), detail.correct ? 1 : 0,
        Math.max(0, Number(detail.elapsedMs) || 0),
      );
    }
    bumpRevision(db);
  });
  return { attemptId, completedAt };
}

export function listPracticalExpressionProgress(db, profileId = getActiveProfileId(db)) {
  return db.prepare(`
    SELECT expression_id,viewed_count,learned_at,test_attempts,correct_count,last_correct,updated_at
    FROM practical_expression_progress WHERE profile_id=? ORDER BY expression_id
  `).all(Number(profileId)).map((row) => ({
    expressionId: row.expression_id,
    viewedCount: Number(row.viewed_count),
    learnedAt: row.learned_at,
    testAttempts: Number(row.test_attempts),
    correctCount: Number(row.correct_count),
    lastCorrect: row.last_correct === null ? null : Boolean(row.last_correct),
    updatedAt: row.updated_at,
  }));
}

export function markPracticalExpressionLearned(db, expressionId, profileId = getActiveProfileId(db)) {
  const id = String(expressionId || "").trim();
  if (!id) throw new Error("학습할 실용 표현 ID가 필요합니다.");
  const now = timestampKst();
  db.prepare(`
    INSERT INTO practical_expression_progress(
      profile_id,expression_id,viewed_count,learned_at,test_attempts,correct_count,last_correct,updated_at
    ) VALUES(?,?,1,?,0,0,NULL,?)
    ON CONFLICT(profile_id,expression_id) DO UPDATE SET
      viewed_count=practical_expression_progress.viewed_count+1,
      learned_at=COALESCE(practical_expression_progress.learned_at,excluded.learned_at),
      updated_at=excluded.updated_at
  `).run(Number(profileId), id, now, now);
  bumpRevision(db);
  return listPracticalExpressionProgress(db, profileId).find((item) => item.expressionId === id);
}

export function listPracticalExamAttempts(db, profileId = getActiveProfileId(db)) {
  return db.prepare(`
    SELECT id,exam_id,difficulty,score,total,accuracy,passed,completed_at
    FROM practical_exam_attempts WHERE profile_id=? ORDER BY id DESC
  `).all(Number(profileId)).map((row) => ({
    id: Number(row.id),
    examId: row.exam_id,
    difficulty: row.difficulty,
    score: Number(row.score),
    total: Number(row.total),
    accuracy: Number(row.accuracy),
    passed: Boolean(row.passed),
    completedAt: row.completed_at,
  }));
}

export function savePracticalExamAttempt(db, examId, difficulty, answers, result, profileId = getActiveProfileId(db)) {
  if (!result || !Array.isArray(result.details) || !result.details.length) throw new Error("저장할 실용 표현 시험 결과가 없습니다.");
  if (!["low", "medium", "high"].includes(difficulty)) throw new Error("지원하지 않는 실용 표현 난이도입니다.");
  const completedAt = timestampKst();
  let attemptId = 0;
  withTransaction(db, () => {
    const saved = db.prepare(`
      INSERT INTO practical_exam_attempts(
        profile_id,exam_id,difficulty,score,total,accuracy,passed,answers_json,completed_at
      ) VALUES(?,?,?,?,?,?,?,?,?)
    `).run(
      Number(profileId), String(examId), difficulty, Number(result.score), Number(result.total),
      Number(result.accuracy), result.passed ? 1 : 0, json(answers || {}), completedAt,
    );
    attemptId = Number(saved.lastInsertRowid);
    const insertResult = db.prepare(`
      INSERT INTO practical_exam_item_results(attempt_id,question_id,expression_id,response,correct)
      VALUES(?,?,?,?,?)
    `);
    const upsertProgress = db.prepare(`
      INSERT INTO practical_expression_progress(
        profile_id,expression_id,viewed_count,learned_at,test_attempts,correct_count,last_correct,updated_at
      ) VALUES(?,?,0,NULL,1,?,?,?)
      ON CONFLICT(profile_id,expression_id) DO UPDATE SET
        test_attempts=practical_expression_progress.test_attempts+1,
        correct_count=practical_expression_progress.correct_count+excluded.correct_count,
        last_correct=excluded.last_correct,
        updated_at=excluded.updated_at
    `);
    for (const detail of result.details) {
      insertResult.run(
        attemptId, String(detail.id), String(detail.expressionId), String(detail.response || ""), detail.correct ? 1 : 0,
      );
      upsertProgress.run(
        Number(profileId), String(detail.expressionId), detail.correct ? 1 : 0, detail.correct ? 1 : 0, completedAt,
      );
    }
    bumpRevision(db);
  });
  return { attemptId, completedAt };
}

export function getSettings(db, profileId = getActiveProfileId(db)) {
  const row = db.prepare("SELECT settings_json FROM profiles WHERE id=?").get(Number(profileId));
  return { ...defaultSettings, ...parseJson(row?.settings_json || getMetadata(db, "settings"), {}) };
}

export function setSettings(db, settings, profileId = getActiveProfileId(db)) {
  const merged = { ...defaultSettings, ...settings };
  validateSettings(merged);
  db.prepare("UPDATE profiles SET settings_json=?,updated_at=? WHERE id=?").run(json(merged), timestampKst(), Number(profileId));
  if (Number(profileId) === getActiveProfileId(db)) setMetadata(db, "settings", json(merged));
  return merged;
}

export function validateSettings(settings) {
  const numericKeys = [
    "new_vocab_per_day",
    "new_vocab_floor",
    "new_vocab_max",
    "new_kanji_per_day",
    "new_kanji_floor",
    "new_kanji_max",
    "new_grammar_per_day",
    "friday_new_line_errors",
    "same_session_retry_gap",
    "vocabulary_reading_gap",
    "vocabulary_meaning_gap",
    "vocabulary_form_gap",
    "vocabulary_closing_gap_percent",
    "mixed_queue_max_streak",
    "fsrs_maximum_interval",
    "same_day_retry_limit",
    "review_backlog_soft_limit",
    "review_backlog_hard_limit",
    "adaptive_accuracy_window",
    "adaptive_expand_min_sessions",
    "adaptive_expand_accuracy",
    "total_weeks",
    "sessions_per_week",
  ];
  for (const key of numericKeys) {
    if (!Number.isInteger(settings[key]) || settings[key] < 0) throw new Error(`Invalid setting: ${key}`);
  }
  if (settings.new_vocab_floor > settings.new_vocab_per_day || settings.new_vocab_per_day > settings.new_vocab_max) {
    throw new Error("Vocabulary load must satisfy floor <= daily <= max");
  }
  if (settings.new_kanji_floor > settings.new_kanji_per_day || settings.new_kanji_per_day > settings.new_kanji_max) {
    throw new Error("Kanji load must satisfy floor <= daily <= max");
  }
  if (settings.review_backlog_soft_limit > settings.review_backlog_hard_limit) {
    throw new Error("Review backlog soft limit must not exceed hard limit");
  }
  if (settings.vocabulary_closing_gap_percent < 25 || settings.vocabulary_closing_gap_percent > 100) {
    throw new Error("Vocabulary closing gap percent must be between 25 and 100");
  }
  if (!Number.isFinite(Number(settings.desired_retention)) || settings.desired_retention < 0.7 || settings.desired_retention > 0.97) {
    throw new Error("desired_retention must be between 0.70 and 0.97");
  }
  if (!Array.isArray(settings.study_days) || settings.study_days.some((day) => !Number.isInteger(day) || day < 1 || day > 5)) {
    throw new Error("study_days must contain Monday-Friday day numbers only");
  }
  return settings;
}

function rowToCard(row) {
  return {
    id: row.id,
    deck: row.deck,
    card_type: row.card_type,
    front: row.front,
    back: row.back,
    tags: parseJson(row.tags_json, []),
    state: row.state,
    interval: row.interval,
    ease: row.ease,
    due: row.due,
    reps: row.reps,
    lapses: row.lapses,
    last_review: row.last_review,
    taught_at: row.taught_at,
    first_test_at: row.first_test_at,
    last_error_type: row.last_error_type,
    created: row.created,
    suspended: Boolean(row.suspended),
    source: row.source,
  };
}

export function listCards(db, profileId = getActiveProfileId(db)) {
  return db.prepare(`
    SELECT c.id,c.deck,c.card_type,c.front,c.back,c.tags_json,c.created,c.source,
      s.state,s.interval,s.ease,s.due,s.reps,s.lapses,s.last_review,s.taught_at,
      s.first_test_at,s.last_error_type,s.suspended
    FROM cards c
    JOIN profile_card_states s ON s.card_id=c.id AND s.profile_id=?
    ORDER BY c.id
  `).all(Number(profileId)).map(rowToCard);
}

export function getCard(db, id, profileId = getActiveProfileId(db)) {
  const row = db.prepare(`
    SELECT c.id,c.deck,c.card_type,c.front,c.back,c.tags_json,c.created,c.source,
      s.state,s.interval,s.ease,s.due,s.reps,s.lapses,s.last_review,s.taught_at,
      s.first_test_at,s.last_error_type,s.suspended
    FROM cards c
    JOIN profile_card_states s ON s.card_id=c.id AND s.profile_id=?
    WHERE c.id=?
  `).get(Number(profileId), id);
  return row ? rowToCard(row) : null;
}

function rowToMemoryState(row) {
  if (!row) return null;
  return {
    profile_id: Number(row.profile_id),
    card_id: row.card_id,
    skill: row.skill,
    fsrs_state: Number(row.fsrs_state),
    due_at: row.due_at,
    stability: Number(row.stability),
    difficulty: Number(row.difficulty),
    elapsed_days: Number(row.elapsed_days),
    scheduled_days: Number(row.scheduled_days),
    learning_steps: Number(row.learning_steps),
    reps: Number(row.reps),
    lapses: Number(row.lapses),
    last_review_at: row.last_review_at,
    confirmed_successes: Number(row.confirmed_successes),
    provisional: Boolean(row.provisional),
    bootstrap: Boolean(row.bootstrap),
    scheduler_version: row.scheduler_version,
    legacy_due: row.legacy_due,
    updated_at: row.updated_at,
  };
}

export function getMemoryState(db, cardId, skill = "composite", profileId = getActiveProfileId(db)) {
  return rowToMemoryState(db.prepare(`
    SELECT * FROM memory_states WHERE profile_id=? AND card_id=? AND skill=?
  `).get(Number(profileId), cardId, skill));
}

export function listMemoryStates(db, cardId = null, profileId = getActiveProfileId(db)) {
  const rows = cardId
    ? db.prepare("SELECT * FROM memory_states WHERE profile_id=? AND card_id=? ORDER BY skill").all(Number(profileId), cardId)
    : db.prepare("SELECT * FROM memory_states WHERE profile_id=? ORDER BY due_at,card_id,skill").all(Number(profileId));
  return rows.map(rowToMemoryState);
}

export function listDueMemoryStates(db, date, profileId = getActiveProfileId(db)) {
  return db.prepare(`
    SELECT m.* FROM memory_states m
    JOIN profile_card_states s ON s.profile_id=m.profile_id AND s.card_id=m.card_id
    WHERE m.profile_id=? AND s.suspended=0 AND s.state IN ('review','relearning')
      AND date(m.due_at,'+9 hours')<=?
      AND NOT EXISTS(
        SELECT 1 FROM reviews r
        WHERE r.profile_id=m.profile_id AND r.card_id=m.card_id AND r.date=?
          AND r.event='review' AND r.scheduler='fsrs'
      )
    ORDER BY m.due_at,m.card_id,m.skill
  `).all(Number(profileId), date, date).map(rowToMemoryState);
}

export function saveMemoryState(db, memory, profileId = getActiveProfileId(db)) {
  const value = { ...memory, profile_id: Number(profileId), updated_at: memory.updated_at || timestampKst() };
  db.prepare(`
    INSERT INTO memory_states(
      profile_id,card_id,skill,fsrs_state,due_at,stability,difficulty,elapsed_days,
      scheduled_days,learning_steps,reps,lapses,last_review_at,confirmed_successes,
      provisional,bootstrap,scheduler_version,legacy_due,updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(profile_id,card_id,skill) DO UPDATE SET
      fsrs_state=excluded.fsrs_state,due_at=excluded.due_at,stability=excluded.stability,
      difficulty=excluded.difficulty,elapsed_days=excluded.elapsed_days,
      scheduled_days=excluded.scheduled_days,learning_steps=excluded.learning_steps,
      reps=excluded.reps,lapses=excluded.lapses,last_review_at=excluded.last_review_at,
      confirmed_successes=excluded.confirmed_successes,provisional=excluded.provisional,
      bootstrap=excluded.bootstrap,scheduler_version=excluded.scheduler_version,
      legacy_due=excluded.legacy_due,updated_at=excluded.updated_at
  `).run(
    value.profile_id, value.card_id, value.skill, Number(value.fsrs_state), value.due_at,
    Number(value.stability || 0), Number(value.difficulty || 0), Number(value.elapsed_days || 0),
    Number(value.scheduled_days || 0), Number(value.learning_steps || 0), Number(value.reps || 0),
    Number(value.lapses || 0), value.last_review_at || null, Number(value.confirmed_successes || 0),
    value.provisional ? 1 : 0, value.bootstrap ? 1 : 0, value.scheduler_version || "fsrs",
    value.legacy_due || null, value.updated_at,
  );
  return getMemoryState(db, value.card_id, value.skill, value.profile_id);
}

export function saveCard(db, card, profileId = getActiveProfileId(db)) {
  validateCard(card);
  const contentExists = Boolean(db.prepare("SELECT id FROM cards WHERE id=?").get(card.id));
  db.prepare(`
    INSERT INTO cards(
      id, deck, card_type, front, back, tags_json, state, interval, ease, due,
      reps, lapses, last_review, taught_at, first_test_at, last_error_type,
      created, suspended, source
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      deck=excluded.deck, card_type=excluded.card_type, front=excluded.front,
      back=excluded.back, tags_json=excluded.tags_json, state=excluded.state,
      interval=excluded.interval, ease=excluded.ease, due=excluded.due,
      reps=excluded.reps, lapses=excluded.lapses, last_review=excluded.last_review,
      taught_at=excluded.taught_at, first_test_at=excluded.first_test_at,
      last_error_type=excluded.last_error_type, created=excluded.created,
      suspended=excluded.suspended, source=excluded.source
  `).run(
    card.id, card.deck, card.card_type, card.front, card.back, json(card.tags || []),
    card.state, Number(card.interval), Number(card.ease), card.due, Number(card.reps || 0),
    Number(card.lapses || 0), card.last_review || null, card.taught_at || null,
    card.first_test_at || null, card.last_error_type || null, card.created || todayKst(),
    card.suspended ? 1 : 0, card.source || "legacy",
  );
  if (!contentExists && !(card.deck === "line_error" && card.source === "actual-line-error")) {
    for (const profile of listProfiles(db)) {
      const settings = getSettings(db, profile.id);
      db.prepare(`
        INSERT OR IGNORE INTO profile_card_states(
          profile_id,card_id,state,interval,ease,due,reps,lapses,last_review,taught_at,
          first_test_at,last_error_type,suspended
        ) VALUES(?,?,'new',0,2.5,?,0,0,NULL,NULL,NULL,NULL,?)
      `).run(profile.id, card.id, settings.course_start, card.suspended ? 1 : 0);
    }
  }
  db.prepare(`
    INSERT INTO profile_card_states(
      profile_id,card_id,state,interval,ease,due,reps,lapses,last_review,taught_at,
      first_test_at,last_error_type,suspended
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(profile_id,card_id) DO UPDATE SET
      state=excluded.state,interval=excluded.interval,ease=excluded.ease,due=excluded.due,
      reps=excluded.reps,lapses=excluded.lapses,last_review=excluded.last_review,
      taught_at=excluded.taught_at,first_test_at=excluded.first_test_at,
      last_error_type=excluded.last_error_type,suspended=excluded.suspended
  `).run(
    Number(profileId), card.id, card.state, Number(card.interval), Number(card.ease), card.due,
    Number(card.reps || 0), Number(card.lapses || 0), card.last_review || null,
    card.taught_at || null, card.first_test_at || null, card.last_error_type || null,
    card.suspended ? 1 : 0,
  );
}

export function upsertSeedCard(db, seedCard) {
  const existing = getCard(db, seedCard.id);
  if (!existing) {
    saveCard(db, seedCard);
    return "inserted";
  }
  saveCard(db, {
    ...seedCard,
    state: existing.state,
    interval: existing.interval,
    ease: existing.ease,
    reps: existing.reps,
    lapses: existing.lapses,
    last_review: existing.last_review,
    taught_at: existing.taught_at,
    first_test_at: existing.first_test_at,
    last_error_type: existing.last_error_type,
    suspended: existing.suspended,
    created: existing.created,
    due: existing.state === "new" ? seedCard.due : existing.due,
  });
  return "updated";
}

export function validateCard(card) {
  for (const key of ["id", "deck", "card_type", "front", "back", "state", "due"]) {
    if (card[key] === undefined || card[key] === null || card[key] === "") throw new Error(`${card.id || "unknown"}: missing ${key}`);
  }
  if (!["vocabulary", "kanji", "grammar", "line_error"].includes(card.deck)) throw new Error(`${card.id}: invalid deck`);
  if (!["new", "learning", "review", "relearning"].includes(card.state)) throw new Error(`${card.id}: invalid state`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(card.due)) throw new Error(`${card.id}: invalid due date`);
  if (!Number.isFinite(Number(card.interval)) || Number(card.interval) < 0) throw new Error(`${card.id}: invalid interval`);
  if (!Number.isFinite(Number(card.ease)) || Number(card.ease) < 1.3 || Number(card.ease) > 3.5) throw new Error(`${card.id}: invalid ease`);
  return card;
}

export function validateDatabase(db) {
  validateSettings(getSettings(db));
  const profileId = getActiveProfileId(db);
  const cards = listCards(db);
  const ids = new Set();
  for (const card of cards) {
    validateCard(card);
    if (ids.has(card.id)) throw new Error(`Duplicate card id: ${card.id}`);
    ids.add(card.id);
  }
  const integrity = db.prepare("PRAGMA integrity_check").all().map((row) => Object.values(row)[0]);
  if (integrity.length !== 1 || integrity[0] !== "ok") throw new Error(`SQLite integrity check failed: ${integrity.join(", ")}`);
  if (getMetadata(db, "word_usage_migrated") === "1") {
    const vocabulary = Number(db.prepare("SELECT COUNT(*) AS count FROM cards WHERE deck='vocabulary'").get().count);
    const profiles = Number(db.prepare("SELECT COUNT(*) AS count FROM word_usage_profiles").get().count);
    if (profiles !== vocabulary) throw new Error(`Word usage profile count ${profiles} does not match vocabulary count ${vocabulary}`);
  }
  if (getMetadata(db, "vocabulary_facets_migrated") === "1") {
    const vocabulary = Number(db.prepare("SELECT COUNT(*) AS count FROM cards WHERE deck='vocabulary'").get().count);
    const facets = Number(db.prepare("SELECT COUNT(*) AS count FROM vocabulary_test_facets WHERE profile_id=?").get(profileId).count);
    if (facets !== vocabulary * 3) throw new Error(`Vocabulary facet count ${facets} does not match expected ${vocabulary * 3}`);
  }
  const stateCount = Number(db.prepare("SELECT COUNT(*) AS count FROM profile_card_states WHERE profile_id=?").get(profileId).count);
  if (stateCount !== cards.length) throw new Error(`Profile state count ${stateCount} does not match active cards ${cards.length}`);
  const memoryStates = listMemoryStates(db, null, profileId);
  for (const memory of memoryStates) {
    if (!memory.skill || !memory.due_at || Number.isNaN(Date.parse(memory.due_at))) throw new Error(`${memory.card_id}: invalid memory state`);
    if (memory.stability < 0 || memory.difficulty < 0 || memory.reps < 0 || memory.lapses < 0) throw new Error(`${memory.card_id}: invalid FSRS values`);
  }
  return {
    ok: true, integrity: "ok", cards: cards.length, memory_states: memoryStates.length,
    profile_id: profileId, profiles: listProfiles(db).length, revision: getRevision(db),
  };
}

export function saveWordUsageProfile(db, profile) {
  db.prepare(`
    INSERT INTO word_usage_profiles(
      card_id,pos_code,morphology_class,usage_kind,raw_pos_json,guide_json,
      exception_code,source,review_status,reviewed_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(card_id) DO UPDATE SET
      pos_code=excluded.pos_code,morphology_class=excluded.morphology_class,
      usage_kind=excluded.usage_kind,raw_pos_json=excluded.raw_pos_json,
      guide_json=excluded.guide_json,exception_code=excluded.exception_code,
      source=excluded.source,review_status=excluded.review_status,reviewed_at=excluded.reviewed_at
  `).run(
    profile.cardId,
    profile.posCode,
    profile.morphologyClass,
    profile.usageKind,
    json(profile.rawPos || []),
    json(profile.guide || {}),
    profile.exceptionCode || null,
    profile.source || "card-rule",
    profile.reviewStatus || "needs-review",
    profile.reviewedAt || timestampKst(),
  );
}

export function getWordUsageProfile(db, cardId) {
  const row = db.prepare("SELECT * FROM word_usage_profiles WHERE card_id=?").get(cardId);
  if (!row) return null;
  return {
    cardId: row.card_id,
    posCode: row.pos_code,
    morphologyClass: row.morphology_class,
    usageKind: row.usage_kind,
    rawPos: parseJson(row.raw_pos_json, []),
    guide: parseJson(row.guide_json, null),
    exceptionCode: row.exception_code,
    source: row.source,
    reviewStatus: row.review_status,
    reviewedAt: row.reviewed_at,
  };
}

export const vocabularyFacetOrder = Object.freeze(["reading", "meaning", "form"]);

function vocabularyFacetGap(settings, facet) {
  if (facet === "reading") return settings.vocabulary_reading_gap;
  if (facet === "meaning") return settings.vocabulary_meaning_gap;
  return settings.vocabulary_form_gap;
}

export function ensureVocabularyFacets(db, card, options = {}) {
  if (!card || card.deck !== "vocabulary") return [];
  const profileId = Number(options.profileId || getActiveProfileId(db));
  const settings = getSettings(db);
  const legacyPassed = Boolean(card.first_test_at);
  const now = options.updatedAt || timestampKst();
  for (const facet of vocabularyFacetOrder) {
    const status = legacyPassed ? "passed" : "locked";
    db.prepare(`
      INSERT INTO vocabulary_test_facets(
        profile_id,card_id,facet,status,anchor_review_id,required_gap,rating,attempts,passed_at,updated_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(profile_id,card_id,facet) DO UPDATE SET required_gap=excluded.required_gap
    `).run(
      profileId, card.id, facet, status, null, vocabularyFacetGap(settings, facet),
      legacyPassed ? "legacy" : null, legacyPassed ? 1 : 0,
      legacyPassed ? card.first_test_at : null, now,
    );
  }
  return getVocabularyFacets(db, card.id, profileId);
}

export function getVocabularyFacets(db, cardId, profileId = getActiveProfileId(db)) {
  const rows = db.prepare(`
    SELECT card_id,facet,status,anchor_review_id,required_gap,rating,attempts,passed_at,updated_at
    FROM vocabulary_test_facets WHERE profile_id=? AND card_id=?
  `).all(Number(profileId), cardId);
  const order = new Map(vocabularyFacetOrder.map((facet, index) => [facet, index]));
  return rows.sort((left, right) => order.get(left.facet) - order.get(right.facet)).map((row) => ({
    cardId: row.card_id,
    facet: row.facet,
    status: row.status,
    anchorReviewId: row.anchor_review_id === null ? null : Number(row.anchor_review_id),
    requiredGap: Number(row.required_gap),
    rating: row.rating,
    attempts: Number(row.attempts),
    passedAt: row.passed_at,
    updatedAt: row.updated_at,
  }));
}

export function beginVocabularyFirstTests(db, cardId, anchorReviewId, updatedAt = timestampKst()) {
  const profileId = getActiveProfileId(db);
  const card = getCard(db, cardId);
  if (!card || card.deck !== "vocabulary") return null;
  ensureVocabularyFacets(db, card, { updatedAt });
  db.prepare(`
    UPDATE vocabulary_test_facets
    SET status='locked',anchor_review_id=NULL,rating=NULL,attempts=0,passed_at=NULL,updated_at=?
    WHERE profile_id=? AND card_id=?
  `).run(updatedAt, profileId, cardId);
  db.prepare(`
    UPDATE vocabulary_test_facets
    SET status='pending',anchor_review_id=?,updated_at=?
    WHERE profile_id=? AND card_id=? AND facet='reading'
  `).run(anchorReviewId, updatedAt, profileId, cardId);
  return vocabularyFacetProgress(db, cardId);
}

export function countDistinctInterveningVocabulary(db, cardId, anchorReviewId) {
  if (!anchorReviewId) return 0;
  const profileId = getActiveProfileId(db);
  return Number(db.prepare(`
    SELECT COUNT(DISTINCT r.card_id) AS count
    FROM reviews r
    JOIN cards c ON c.id=r.card_id
    WHERE r.profile_id=? AND r.id>? AND r.card_id<>? AND c.deck='vocabulary'
      AND r.event IN ('teach','review','facet_review','relearn')
  `).get(profileId, anchorReviewId, cardId).count || 0);
}

export function vocabularyFacetProgress(db, cardId) {
  const facets = getVocabularyFacets(db, cardId).map((facet) => {
    const processedOtherWords = facet.status === "pending"
      ? countDistinctInterveningVocabulary(db, cardId, facet.anchorReviewId)
      : 0;
    return {
      ...facet,
      processedOtherWords,
      eligible: facet.status === "pending" && processedOtherWords >= facet.requiredGap,
    };
  });
  const current = facets.find((facet) => facet.status !== "passed") || null;
  return { cardId, facets, current, complete: facets.length === vocabularyFacetOrder.length && facets.every((facet) => facet.status === "passed") };
}

export function setVocabularyFacetState(db, cardId, facet, values = {}) {
  if (!vocabularyFacetOrder.includes(facet)) throw new Error(`Invalid vocabulary facet: ${facet}`);
  const profileId = getActiveProfileId(db);
  const current = db.prepare("SELECT * FROM vocabulary_test_facets WHERE profile_id=? AND card_id=? AND facet=?").get(profileId, cardId, facet);
  if (!current) throw new Error(`${cardId}: missing vocabulary facet ${facet}`);
  const next = {
    status: values.status ?? current.status,
    anchorReviewId: values.anchorReviewId !== undefined ? values.anchorReviewId : current.anchor_review_id,
    rating: values.rating !== undefined ? values.rating : current.rating,
    attempts: values.attempts !== undefined ? values.attempts : Number(current.attempts),
    passedAt: values.passedAt !== undefined ? values.passedAt : current.passed_at,
    requiredGap: values.requiredGap !== undefined ? values.requiredGap : Number(current.required_gap),
    updatedAt: values.updatedAt || timestampKst(),
  };
  db.prepare(`
    UPDATE vocabulary_test_facets
    SET status=?,anchor_review_id=?,rating=?,attempts=?,passed_at=?,required_gap=?,updated_at=?
    WHERE profile_id=? AND card_id=? AND facet=?
  `).run(next.status, next.anchorReviewId, next.rating, next.attempts, next.passedAt, next.requiredGap, next.updatedAt, profileId, cardId, facet);
  return vocabularyFacetProgress(db, cardId);
}

export function vocabularyFacetSummary(db, curriculumDay = null) {
  const profileId = getActiveProfileId(db);
  const parameters = [];
  let dayFilter = "";
  if (curriculumDay) {
    dayFilter = "AND EXISTS (SELECT 1 FROM json_each(c.tags_json) tag WHERE tag.value=?)";
    parameters.push(`day${String(curriculumDay).padStart(3, "0")}`);
  }
  const rows = db.prepare(`
    SELECT f.facet,f.status,COUNT(*) AS count
    FROM vocabulary_test_facets f
    JOIN cards c ON c.id=f.card_id
    JOIN profile_card_states s ON s.card_id=c.id AND s.profile_id=f.profile_id
    WHERE f.profile_id=? AND c.deck='vocabulary' AND s.suspended=0 ${dayFilter}
    GROUP BY f.facet,f.status
  `).all(profileId, ...parameters);
  const byFacet = Object.fromEntries(vocabularyFacetOrder.map((facet) => [facet, { passed: 0, total: 0, pending: 0 }]));
  for (const value of rows) {
    const count = Number(value.count);
    byFacet[value.facet].total += count;
    if (value.status === "passed") byFacet[value.facet].passed += count;
    else byFacet[value.facet].pending += count;
  }
  const integrated = Number(db.prepare(`
    SELECT COUNT(*) AS count FROM cards c
    JOIN profile_card_states s ON s.card_id=c.id AND s.profile_id=?
    WHERE c.deck='vocabulary' AND s.suspended=0 AND s.first_test_at IS NOT NULL ${dayFilter}
  `).get(profileId, ...parameters).count || 0);
  const total = byFacet.reading.total;
  return { byFacet, integrated: { passed: integrated, total, pending: Math.max(0, total - integrated) } };
}

export function addReview(db, entry) {
  const profileId = Number(entry.profile_id || getActiveProfileId(db));
  const result = db.prepare(`
    INSERT INTO reviews(
      event,date,card_id,rating,error_type,previous_json,next_json,payload_json,
      created_at,profile_id,memory_skill,scheduler,response_confidence
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    entry.event,
    entry.date,
    entry.card_id || entry.id || null,
    entry.rating || null,
    entry.error_type || null,
    entry.previous ? json(entry.previous) : null,
    entry.next ? json(entry.next) : null,
    json(entry.payload || {}),
    entry.created_at || timestampKst(),
    profileId,
    entry.memory_skill || null,
    entry.scheduler || "legacy",
    entry.response_confidence || null,
  );
  return Number(result.lastInsertRowid);
}

export function addError(db, entry) {
  const profileId = Number(entry.profile_id || getActiveProfileId(db));
  return Number(db.prepare(`
    INSERT INTO errors(card_id,review_id,error_type,identified_at,resolved_at,note,profile_id)
    VALUES(?,?,?,?,?,?,?)
  `).run(entry.card_id, entry.review_id || null, entry.error_type || "unspecified", entry.identified_at || timestampKst(), entry.resolved_at || null, entry.note || null, profileId).lastInsertRowid);
}

export function resolveLatestError(db, cardId, resolvedAt = timestampKst()) {
  const profileId = getActiveProfileId(db);
  const row = db.prepare("SELECT id FROM errors WHERE profile_id=? AND card_id = ? AND resolved_at IS NULL ORDER BY id DESC LIMIT 1").get(profileId, cardId);
  if (row) db.prepare("UPDATE errors SET resolved_at = ? WHERE id = ?").run(resolvedAt, row.id);
  return row?.id ?? null;
}

export function setRuntimeState(db, key, value) {
  const profileId = getActiveProfileId(db);
  db.prepare(`
    INSERT INTO runtime_state(profile_id,key,value_json) VALUES(?,?,?)
    ON CONFLICT(profile_id,key) DO UPDATE SET value_json=excluded.value_json
  `).run(profileId, key, json(value));
}

export function getRuntimeState(db, key, fallback = null) {
  const profileId = getActiveProfileId(db);
  const row = db.prepare("SELECT value_json FROM runtime_state WHERE profile_id=? AND key = ?").get(profileId, key);
  return row ? parseJson(row.value_json, fallback) : fallback;
}

function curriculumDay(card) {
  const tag = (card.tags || []).find((item) => /^day\d{3}$/.test(item));
  return tag ? Number(tag.slice(3)) : null;
}

export function curriculumDayStatuses(db) {
  const settings = getSettings(db);
  const totalSessions = settings.total_weeks * settings.sessions_per_week;
  const baseExpected = {
    vocabulary: settings.new_vocab_per_day,
    kanji: settings.new_kanji_per_day,
    grammar: settings.new_grammar_per_day,
  };
  const statuses = Array.from({ length: totalSessions }, (_, index) => ({
    day: index + 1,
    // The fixed 180-pattern grammar map is acquired over days 1-90.
    // Days 91-100 use that slot for cumulative grammar review/application.
    expected: { ...baseExpected, grammar: index < 90 ? baseExpected.grammar : 0 },
    available: { vocabulary: 0, kanji: 0, grammar: 0 },
    started: { vocabulary: 0, kanji: 0, grammar: 0 },
    tested: { vocabulary: 0, kanji: 0, grammar: 0 },
    ready: false,
    complete: false,
  }));
  for (const card of listCards(db)) {
    const day = curriculumDay(card);
    if (!day || day > totalSessions || card.suspended || !(card.tags || []).includes("content-reviewed")) continue;
    if (!Object.hasOwn(baseExpected, card.deck)) continue;
    const status = statuses[day - 1];
    status.available[card.deck]++;
    if (card.taught_at) status.started[card.deck]++;
    if (card.first_test_at) status.tested[card.deck]++;
  }
  for (const status of statuses) {
    status.ready = Object.entries(status.expected).every(([deck, count]) => status.available[deck] >= count);
    status.complete = status.ready && Object.entries(status.expected).every(([deck, count]) => status.tested[deck] >= count);
  }
  return statuses;
}

export function courseProgress(db) {
  const profileId = getActiveProfileId(db);
  const settings = getSettings(db);
  const statuses = curriculumDayStatuses(db);
  let completed = 0;
  for (const status of statuses) {
    if (!status.complete) break;
    completed++;
  }
  let readyThrough = 0;
  for (const status of statuses) {
    if (!status.ready) break;
    readyThrough++;
  }
  const nextSession = Math.min(settings.total_weeks * settings.sessions_per_week, completed + 1);
  const currentWeek = Math.min(settings.total_weeks, Math.floor((nextSession - 1) / settings.sessions_per_week) + 1);
  const positionInWeek = ((nextSession - 1) % settings.sessions_per_week) + 1;
  const lastSession = db.prepare("SELECT * FROM sessions WHERE profile_id=? AND completed=1 ORDER BY id DESC LIMIT 1").get(profileId) || null;
  return {
    completed_sessions: completed,
    total_sessions: settings.total_weeks * settings.sessions_per_week,
    next_session: nextSession,
    current_week: currentWeek,
    position_in_week: positionInWeek,
    last_session: lastSession,
    ready_through: readyThrough,
    current_day_status: statuses[nextSession - 1] || null,
    day_statuses: statuses,
  };
}

export function reconcileCourseCompletions(db, options = {}) {
  const profileId = getActiveProfileId(db);
  const progress = courseProgress(db);
  const activeSession = getRuntimeState(db, "active_session", null);
  let insertedSessions = 0;
  let insertedCheckpoints = 0;
  for (let day = 1; day <= progress.completed_sessions; day++) {
    let session = db.prepare("SELECT * FROM sessions WHERE profile_id=? AND completed=1 AND session_no=? ORDER BY id DESC LIMIT 1").get(profileId, day) || null;
    const dayTag = `day${String(day).padStart(3, "0")}`;
    const reviewRows = db.prepare(`
      SELECT r.card_id,r.rating,r.date,r.created_at
      FROM reviews r
      JOIN cards c ON c.id=r.card_id
      JOIN json_each(c.tags_json) tag ON tag.value=?
      JOIN profile_card_states s ON s.card_id=c.id AND s.profile_id=r.profile_id
      WHERE r.profile_id=? AND r.event='review' AND s.suspended=0
      ORDER BY r.id
    `).all(dayTag, profileId);
    const firstByCard = new Map();
    for (const row of reviewRows) if (!firstByCard.has(row.card_id)) firstByCard.set(row.card_id, row);
    const firstRatings = [...firstByCard.values()];
    const correct = firstRatings.filter((row) => ["hard", "good", "easy"].includes(row.rating)).length;
    const accuracy = firstRatings.length ? Math.round((correct / firstRatings.length) * 100) : null;
    const latest = reviewRows.at(-1) || null;
    const savedAt = latest?.created_at || timestampKst();
    const completedDate = latest?.date || todayKst();
    const knownMinutes = Math.max(
      Number(options.minutes || 0),
      Number(db.prepare("SELECT MAX(minutes_spent) AS minutes FROM checkpoints WHERE profile_id=? AND date=?").get(profileId, completedDate)?.minutes || 0),
    );
    const status = progress.day_statuses[day - 1];
    const label = `${day}일차 완료: 단어 ${status.tested.vocabulary}개·한자 ${status.tested.kanji}자·문법 ${status.tested.grammar}개 첫 테스트 완료`;
    if (!session) {
      const sessionId = insertSession(db, {
        date_time_kst: savedAt,
        environment: activeSession?.mode || options.mode || "웹앱",
        session_no: day,
        week: Math.floor((day - 1) / getSettings(db).sessions_per_week) + 1,
        topic: label,
        duration_min: knownMinutes,
        accuracy_percent: accuracy,
        strength: "일일 배정 카드 첫 테스트 완료",
        focus_next: `${Math.min(progress.total_sessions, day + 1)}일차 및 만기 복습`,
        home_review: "오답·재학습 카드는 SRS 일정에 따라 복습",
        completed: true,
        db_revision: getRevision(db) + 1,
      });
      session = db.prepare("SELECT * FROM sessions WHERE id=?").get(sessionId);
      insertedSessions++;
    } else if (!Number(session.duration_min) && knownMinutes) {
      db.prepare("UPDATE sessions SET duration_min=? WHERE id=?").run(knownMinutes, session.id);
      session = { ...session, duration_min: knownMinutes };
    }
    const checkpoint = db.prepare("SELECT id FROM checkpoints WHERE profile_id=? AND session_id=? AND complete=1 LIMIT 1").get(profileId, session.id);
    if (!checkpoint) {
      insertCheckpoint(db, {
        saved_at: savedAt,
        date: completedDate,
        mode: session.environment,
        step: 99,
        label,
        minutes_spent: Number(session.duration_min || options.minutes || 0),
        complete: true,
        session_id: session.id,
      });
      insertedCheckpoints++;
    } else if (knownMinutes) {
      db.prepare("UPDATE checkpoints SET minutes_spent=? WHERE id=? AND minutes_spent=0").run(knownMinutes, checkpoint.id);
    }
  }
  if (activeSession?.session_no && activeSession.session_no <= progress.completed_sessions) {
    setRuntimeState(db, "active_session", null);
  }
  const { day_statuses: _dayStatuses, ...summary } = progress;
  return { ...summary, inserted_sessions: insertedSessions, inserted_checkpoints: insertedCheckpoints };
}

export function recentAccuracy(db, limit = 5) {
  const profileId = getActiveProfileId(db);
  const rows = db.prepare(`
    SELECT accuracy_percent FROM sessions
    WHERE profile_id=? AND completed=1 AND session_no > 0 AND accuracy_percent IS NOT NULL
    ORDER BY id DESC LIMIT ?
  `).all(profileId, limit);
  if (!rows.length) return { count: 0, average: null, values: [] };
  const values = rows.map((row) => Number(row.accuracy_percent));
  return { count: values.length, average: values.reduce((sum, value) => sum + value, 0) / values.length, values };
}

export function insertSession(db, session) {
  const profileId = Number(session.profile_id || getActiveProfileId(db));
  const result = db.prepare(`
    INSERT INTO sessions(
      date_time_kst,environment,session_no,week,topic,duration_min,accuracy_percent,
      strength,focus_next,home_review,completed,db_revision,profile_id
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    session.date_time_kst,
    session.environment,
    session.session_no,
    session.week,
    session.topic,
    session.duration_min || 0,
    session.accuracy_percent ?? null,
    session.strength || "",
    session.focus_next || "",
    session.home_review || "",
    session.completed === false ? 0 : 1,
    session.db_revision || 0,
    profileId,
  );
  return Number(result.lastInsertRowid);
}

export function insertCheckpoint(db, checkpoint) {
  const profileId = Number(checkpoint.profile_id || getActiveProfileId(db));
  const result = db.prepare(`
    INSERT INTO checkpoints(saved_at,date,mode,step,label,minutes_spent,complete,session_id,profile_id)
    VALUES(?,?,?,?,?,?,?,?,?)
  `).run(
    checkpoint.saved_at,
    checkpoint.date,
    checkpoint.mode,
    checkpoint.step,
    checkpoint.label,
    checkpoint.minutes_spent || 0,
    checkpoint.complete ? 1 : 0,
    checkpoint.session_id || null,
    profileId,
  );
  return Number(result.lastInsertRowid);
}

function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function atomicWrite(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temp, content, "utf8");
  try {
    fs.renameSync(temp, filePath);
  } catch (error) {
    if (!["EEXIST", "EPERM"].includes(error.code)) throw error;
    fs.rmSync(filePath, { force: true });
    fs.renameSync(temp, filePath);
  }
}

function hashFile(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function reviewRows(db) {
  const profileId = getActiveProfileId(db);
  return db.prepare("SELECT * FROM reviews WHERE profile_id=? ORDER BY id").all(profileId).map((row) => ({
    event: row.event,
    date: row.date,
    id: row.card_id,
    rating: row.rating || undefined,
    error_type: row.error_type || undefined,
    previous: parseJson(row.previous_json, undefined),
    next: parseJson(row.next_json, undefined),
    ...parseJson(row.payload_json, {}),
    created_at: row.created_at,
  }));
}

export function deriveHandoff(db) {
  const profileId = getActiveProfileId(db);
  const progress = courseProgress(db);
  const revision = getRevision(db);
  const latest = db.prepare("SELECT * FROM sessions WHERE profile_id=? AND completed=1 ORDER BY id DESC LIMIT 1").get(profileId);
  const checkpoint = db.prepare("SELECT * FROM checkpoints WHERE profile_id=? ORDER BY id DESC LIMIT 1").get(profileId);
  const counts = listCards(db).filter((card) => !card.suspended).reduce((summary, card) => {
    summary[card.deck] = (summary[card.deck] || 0) + 1;
    return summary;
  }, {});
  const targetGrammar = Number(getMetadata(db, "mastery_target_grammar") || 180);
  const nextLabel = progress.completed_sessions >= progress.total_sessions
    ? "100일 표준 과정 완료·숙달 기준 확인"
    : `${progress.current_week}주차 ${progress.position_in_week}회차`;
  return `# 학습 인계 상태\n\n` +
    `- 마지막 갱신: ${timestampKst()}\n` +
    `- 단일 원본: data/nihongo-coach.db (revision ${revision})\n` +
    `- 완료한 정규 수업 수: ${progress.completed_sessions} / ${progress.total_sessions}\n` +
    `- 현재 주차: ${progress.current_week}주차\n` +
    `- 다음 단계: ${nextLabel}\n` +
    `- 최근 정답률: ${latest?.accuracy_percent ?? "미측정"}${latest?.accuracy_percent !== null && latest?.accuracy_percent !== undefined ? "%" : ""}\n` +
    `- 활성 학습 모드: PC 모드 / 모바일 모드 (텍스트 전용)\n\n` +
    `## 최신 저장점\n\n` +
    (checkpoint
      ? `- ${checkpoint.saved_at} · ${checkpoint.mode} · ${checkpoint.label} · ${checkpoint.minutes_spent}분 · ${checkpoint.complete ? "완료" : "진행 중"}\n`
      : `- 저장된 체크포인트 없음\n`) +
    `\n## 최근 완료 수업\n\n` +
    (latest
      ? `- ${latest.date_time_kst} · ${latest.environment} · ${latest.topic} · ${latest.duration_min}분 · 정답률 ${latest.accuracy_percent ?? "미측정"}${latest.accuracy_percent !== null ? "%" : ""}\n`
      : `- 완료 수업 없음\n`) +
    `\n## 카드 현황\n\n` +
    `- 단어 ${counts.vocabulary || 0}장, 한자 ${counts.kanji || 0}장, 문법 ${counts.grammar || 0}장, 실제 LINE 오답 ${counts.line_error || 0}장\n` +
    `- 검수 완료 실행 교재는 어휘 ${counts.vocabulary || 0}장·한자 ${counts.kanji || 0}장·문법 ${counts.grammar || 0}장이며, 문법 전체 지도는 ${targetGrammar}문형이다.\n` +
    `- 어휘·한자·문법 전 영역이 ${progress.ready_through}일차까지 연속 학습 가능하다.\n` +
    `- 샘플 오답 카드는 중지 상태로 유지하고 실제 오류만 복습에 사용한다.\n\n` +
    `## 다음 수업 운영\n\n` +
    `1. 모드 호출 시 이 DB의 최신 저장점과 오늘 분량을 먼저 보고한다.\n` +
    `2. 만기 복습 뒤 신규 교습과 읽기·뜻·표기 분산 첫 테스트를 할당량 간격에 맞춰 섞고, 오답은 재교습 뒤 같은 유형만 재시험한다.\n` +
    `3. 학습종료 시 세션·체크포인트를 한 트랜잭션으로 저장하고 파생 파일과 엑셀을 갱신·검증한다.\n` +
    `4. 신규 단어에는 히라가나 읽기와 한국어식 발음을 병기하며, 한국어식 발음은 암기 보조로만 사용한다.\n` +
    `5. 한자 어휘는 단어 전체 읽기를 우선하고, 필요한 경우에만 음독·훈독을 보충한다.\n` +
    `6. 교습·힌트 연습은 이해하기 쉽게 진행하고, 첫 테스트·복습은 모든 보조 정보를 가린 채 엄격하게 평가한다.\n` +
    `7. 표준 100일 동안 어휘 4,000개·한자 1,000자·문법 ${targetGrammar}문형을 목표로 하며 숙달 기준 미달 시 자동 연장한다.\n` +
    `8. 말하기·듣기·발음 평가는 PC·모바일 모두 사용하지 않는다.\n` +
    `9. 단어 교습에서는 품사에 맞는 형태·완성형·만드는 법·주요 용도 표를 보여 주되 테스트에서는 숨긴다.\n`;
}

export function exportCompatibility(db, options = {}) {
  const profileId = getActiveProfileId(db);
  const root = options.root || projectRoot;
  const cards = listCards(db);
  const settings = getSettings(db);
  const reviews = reviewRows(db);
  const sessions = db.prepare("SELECT * FROM sessions WHERE profile_id=? ORDER BY id").all(profileId);
  const checkpoint = db.prepare("SELECT * FROM checkpoints WHERE profile_id=? ORDER BY id DESC LIMIT 1").get(profileId) || null;
  const activeSession = getRuntimeState(db, "active_session", null);

  const cardsPath = path.join(root, "srs", "cards.json");
  const reviewPath = path.join(root, "srs", "review-log.jsonl");
  const progressPath = path.join(root, "logs", "progress.csv");
  const sessionPath = path.join(root, "navigation", "session-state.json");
  const handoffPath = path.join(root, "learning", "handoff.md");

  atomicWrite(cardsPath, `${JSON.stringify({ version: 2, source: "data/nihongo-coach.db", revision: getRevision(db), settings, cards }, null, 2)}\n`);
  atomicWrite(reviewPath, reviews.map((row) => JSON.stringify(row)).join("\n") + (reviews.length ? "\n" : ""));

  const headers = ["date_time_kst", "environment", "session_no", "week", "topic", "duration_min", "accuracy_percent", "strength", "focus_next", "home_review"];
  const csv = [headers.join(","), ...sessions.map((row) => headers.map((key) => csvCell(row[key])).join(","))].join("\n") + "\n";
  atomicWrite(progressPath, csv);

  atomicWrite(sessionPath, `${JSON.stringify({
    version: 2,
    source: "data/nihongo-coach.db",
    profile_id: profileId,
    revision: getRevision(db),
    updated_at: getMetadata(db, "updated_at") || timestampKst(),
    active_session: activeSession,
    last_checkpoint: checkpoint ? {
      saved_at: checkpoint.saved_at,
      date: checkpoint.date,
      mode: checkpoint.mode,
      step: checkpoint.step,
      label: checkpoint.label,
      minutes_spent: checkpoint.minutes_spent,
      complete: Boolean(checkpoint.complete),
    } : null,
  }, null, 2)}\n`);
  atomicWrite(handoffPath, deriveHandoff(db));

  const exported = [cardsPath, reviewPath, progressPath, sessionPath, handoffPath];
  const manifest = {
    version: 1,
    profile_id: profileId,
    source: path.relative(root, resolveDbPath(options.dbPath)).replaceAll("\\", "/"),
    db_revision: getRevision(db),
    exported_at: timestampKst(),
    files: Object.fromEntries(exported.map((filePath) => [path.relative(root, filePath).replaceAll("\\", "/"), hashFile(filePath)])),
  };
  const manifestPath = path.join(root, "data", "export-manifest.json");
  atomicWrite(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return { manifest, manifestPath, exported };
}

export function verifyCompatibility(db, options = {}) {
  const root = options.root || projectRoot;
  const manifestPath = path.join(root, "data", "export-manifest.json");
  if (!fs.existsSync(manifestPath)) throw new Error("Missing data/export-manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (Number(manifest.db_revision) !== getRevision(db)) throw new Error(`Export revision ${manifest.db_revision} does not match DB revision ${getRevision(db)}`);
  for (const [relative, expected] of Object.entries(manifest.files || {})) {
    const filePath = path.join(root, relative);
    if (!fs.existsSync(filePath)) throw new Error(`Missing exported file: ${relative}`);
    const actual = hashFile(filePath);
    if (actual !== expected) throw new Error(`Export hash mismatch: ${relative}`);
  }
  const cards = JSON.parse(fs.readFileSync(path.join(root, "srs", "cards.json"), "utf8"));
  if (cards.cards.length !== listCards(db).length) throw new Error("Exported cards count mismatch");
  return { ok: true, db_revision: getRevision(db), files: Object.keys(manifest.files).length };
}

export function backupDatabase(db, destination) {
  db.exec("PRAGMA wal_checkpoint(FULL)");
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const source = db.prepare("PRAGMA database_list").all().find((row) => row.name === "main")?.file;
  if (!source) throw new Error("Unable to resolve the active SQLite database path");
  fs.copyFileSync(source, destination);
  return destination;
}
