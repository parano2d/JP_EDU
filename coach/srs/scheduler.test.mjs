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
  courseProgress,
  exportCompatibility,
  getCard,
  insertSession,
  openDatabase,
  reconcileCourseCompletions,
  saveCard,
  saveMemoryState,
  setSettings,
  timestampKst,
  withTransaction,
} from "../data/store.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const scheduler = path.join(here, "scheduler.mjs");
const fixtureDate = "2026-07-27";

function runChild(root, dbPath, args, { expectFailure = false } = {}) {
  try {
    const stdout = execFileSync(process.execPath, [scheduler, ...args], {
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_NO_WARNINGS: "1",
        NIHONGO_COACH_DB_PATH: dbPath,
        NIHONGO_COACH_PROJECT_ROOT: root,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (expectFailure) assert.fail(`Expected failure: ${args.join(" ")}`);
    return JSON.parse(stdout);
  } catch (error) {
    if (!expectFailure) throw error;
    return String(error.stderr || error.message);
  }
}

async function withFixture(runTest) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nihongo-coach-srs-"));
  const dbPath = path.join(root, "data", "nihongo-coach.db");
  const db = openDatabase({ dbPath });
  try {
    withTransaction(db, () => {
      setSettings(db, {});
      for (const card of seedCards()) saveCard(db, card);
      saveCard(db, {
        id: "line-error-actual-001",
        deck: "line_error",
        card_type: "error",
        front: "오류 문장을 고치세요.",
        back: "정답: 今、帰る準備をしています。",
        tags: ["line_error", "actual"],
        state: "review",
        interval: 1,
        ease: 2.3,
        due: fixtureDate,
        reps: 1,
        lapses: 1,
        last_review: "2026-07-24",
        taught_at: "2026-07-24",
        first_test_at: "2026-07-24",
        last_error_type: "expression",
        created: "2026-07-24",
        suspended: false,
        source: "test",
      });
      saveCard(db, {
        id: "line-error-sample-001",
        deck: "line_error",
        card_type: "error",
        front: "샘플",
        back: "정답: 샘플",
        tags: ["line_error", "sample"],
        state: "new",
        interval: 0,
        ease: 2.5,
        due: "2026-07-31",
        reps: 0,
        lapses: 0,
        last_review: null,
        taught_at: null,
        first_test_at: null,
        last_error_type: null,
        created: "2026-07-24",
        suspended: true,
        source: "test",
      });
      bumpRevision(db);
    });
    exportCompatibility(db, { root, dbPath });
    await runTest({
      root,
      dbPath,
      db,
      run: (args, options) => runChild(root, dbPath, args, options),
    });
  } finally {
    db.close();
    const resolved = path.resolve(root);
    assert(resolved.startsWith(path.resolve(os.tmpdir())));
    await fs.rm(resolved, { recursive: true, force: true });
  }
}

test("new cards must be taught before the first test", async () => {
  await withFixture(async ({ run }) => {
    const initial = run(["due", "--date", fixtureDate]);
    const vocabulary = initial.study_cards.filter((card) => card.deck === "vocabulary");
    const id = vocabulary[0].id;
    const rejected = run(["rate", "--id", id, "--rating", "good", "--date", fixtureDate], { expectFailure: true });
    assert.match(rejected, /teach를 완료/);
    for (const card of vocabulary.slice(0, 6)) run(["teach", "--id", card.id, "--date", fixtureDate]);
    const afterTeaching = run(["due", "--date", fixtureDate]);
    const delayed = afterTeaching.test_cards.find((card) => card.id === id);
    assert.equal(delayed.state, "learning");
    assert.equal(delayed.first_test_facet, "reading");
    assert(!afterTeaching.study_cards.some((card) => card.id === id));

    const reading = run(["rate", "--id", id, "--facet", "reading", "--rating", "good", "--date", fixtureDate]);
    assert.equal(reading.first_test_complete, false);
    for (const card of vocabulary.slice(6, 13)) run(["teach", "--id", card.id, "--date", fixtureDate]);
    assert.equal(run(["due", "--date", fixtureDate]).test_cards.find((card) => card.id === id).first_test_facet, "meaning");
    run(["rate", "--id", id, "--facet", "meaning", "--rating", "good", "--date", fixtureDate]);
    for (const card of vocabulary.slice(13, 23)) run(["teach", "--id", card.id, "--date", fixtureDate]);
    assert.equal(run(["due", "--date", fixtureDate]).test_cards.find((card) => card.id === id).first_test_facet, "form");
    const finished = run(["rate", "--id", id, "--facet", "form", "--rating", "good", "--date", fixtureDate]);
    assert.equal(finished.first_test_complete, true);
    assert.equal(finished.next.state, "review");
  });
});

test("Again requires error-specific relearning before same-session retest", async () => {
  await withFixture(async ({ run }) => {
    const vocabulary = run(["due", "--date", fixtureDate]).study_cards.filter((card) => card.deck === "vocabulary");
    const id = vocabulary[0].id;
    for (const card of vocabulary.slice(0, 6)) run(["teach", "--id", card.id, "--date", fixtureDate]);
    const failed = run(["rate", "--id", id, "--facet", "reading", "--rating", "again", "--error-type", "reading", "--date", fixtureDate]);
    assert.equal(failed.next.state, "relearning");
    const earlyRetest = run(["rate", "--id", id, "--facet", "reading", "--rating", "good", "--date", fixtureDate], { expectFailure: true });
    assert.match(earlyRetest, /5개 중 0개/);
    const relearned = run(["relearn", "--id", id, "--facet", "reading", "--error-type", "reading", "--date", fixtureDate]);
    assert.equal(relearned.event, "relearn");
    for (const card of vocabulary.slice(6, 11)) run(["teach", "--id", card.id, "--date", fixtureDate]);
    const passed = run(["rate", "--id", id, "--facet", "reading", "--rating", "good", "--date", fixtureDate]);
    assert.equal(passed.next.state, "learning");
    assert.equal(passed.next.facet, "meaning");
  });
});

test("weekends block teaching, rating, and relearning", async () => {
  await withFixture(async ({ run, db }) => {
    const id = "vocab-w01-001";
    const weekend = run(["due", "--date", "2026-08-01"]);
    assert.equal(weekend.study_day, false);
    assert.equal(weekend.total_actions, 0);
    assert.match(run(["teach", "--id", id, "--date", "2026-08-01"], { expectFailure: true }), /토·일요일/);
    const card = getCard(db, id);
    saveCard(db, { ...card, state: "relearning", due: "2026-08-03", last_review: fixtureDate });
    assert.match(run(["relearn", "--id", id, "--date", "2026-08-01"], { expectFailure: true }), /토·일요일/);
  });
});

test("schedule bypass is rejected for future cards while Friday keeps regular teaching", async () => {
  await withFixture(async ({ run }) => {
    assert.match(run(["teach", "--id", "vocab-w02-001", "--date", fixtureDate], { expectFailure: true }), /오늘의 신규 교습 목록/);
    assert.match(run(["teach", "--id", "grammar-w04-004", "--date", "2026-07-31"], { expectFailure: true }), /오늘의 신규 교습 목록/);
    assert.match(run(["rate", "--id", "line-error-actual-001", "--rating", "good", "--date", "2026-07-24"], { expectFailure: true }), /오늘 평가 대상/);
  });
});

test("a fully first-tested day completes the course day while all 100 days remain prepared", async () => {
  await withFixture(async ({ run, db }) => {
    withTransaction(db, () => {
      const cards = db.prepare("SELECT id FROM cards WHERE suspended=0 AND tags_json LIKE '%day001%' AND tags_json LIKE '%content-reviewed%'").all();
      for (const { id } of cards) {
        const card = getCard(db, id);
        saveCard(db, { ...card, state: "review", due: "2026-07-31", taught_at: fixtureDate, first_test_at: fixtureDate, reps: 1 });
      }
      const reconciled = reconcileCourseCompletions(db, { mode: "웹앱" });
      assert.equal(reconciled.completed_sessions, 1);
      assert.equal(reconciled.inserted_sessions, 1);
      bumpRevision(db);
    });

    const progress = courseProgress(db);
    assert.equal(progress.completed_sessions, 1);
    assert.equal(progress.next_session, 2);
    assert.equal(progress.ready_through, 100);
    assert.equal(progress.day_statuses[89].expected.grammar, 2);
    assert.equal(progress.day_statuses[90].expected.grammar, 0);
    assert.equal(progress.day_statuses[99].ready, true);
    assert.match(db.prepare("SELECT label FROM checkpoints ORDER BY id DESC LIMIT 1").get().label, /1일차 완료/);

    const advance = run(["due", "--date", fixtureDate, "--curriculum-day", "2"]);
    assert.equal(advance.completed_sessions, 1);
    assert.equal(advance.active_curriculum_day, 2);
    assert.equal(advance.study_cards.filter((card) => card.deck === "vocabulary").length, 40);
    assert.equal(advance.study_cards.filter((card) => card.deck === "kanji").length, 10);
    assert.equal(advance.study_cards.filter((card) => card.deck === "grammar").length, 2);
    assert.match(run(["due", "--date", fixtureDate, "--curriculum-day", "3"], { expectFailure: true }), /다음 순서인 2일차/);
    const taught = run(["teach", "--id", "vocab-w02-001", "--date", fixtureDate, "--curriculum-day", "2"]);
    assert.equal(taught.card.state, "learning");
  });
});

test("adaptive expansion never borrows cards from the next curriculum day", async () => {
  await withFixture(async ({ run, db }) => {
    withTransaction(db, () => {
      for (let index = 1; index <= 3; index++) {
        insertSession(db, {
          date_time_kst: timestampKst(), environment: "PC 모드", session_no: index, week: 1,
          topic: `성과 ${index}`, duration_min: 20, accuracy_percent: 90, completed: true,
        });
      }
      bumpRevision(db);
    });
    const due = run(["due", "--date", "2026-07-30"]);
    assert.equal(due.adaptive_load.vocabulary, 48);
    assert.equal(due.adaptive_load.kanji, 12);
    assert.equal(due.study_cards.filter((card) => card.deck === "vocabulary").length, 40);
    assert.equal(due.study_cards.filter((card) => card.deck === "kanji").length, 10);
    assert(due.study_cards.every((card) => !card.tags?.some((tag) => /^day\d{3}$/u.test(tag)) || card.tags.includes("day001")));
  });
});

test("adaptive load shrinks at soft backlog and stops at hard backlog", async () => {
  await withFixture(async ({ run, db }) => {
    withTransaction(db, () => {
      for (let index = 1; index <= 119; index++) {
        saveCard(db, {
          id: `backlog-soft-${index}`, deck: "line_error", card_type: "error",
          front: `복습 오류 ${index}`, back: "정답: 복습", tags: ["line_error", "actual"],
          state: "review", interval: 1, ease: 2.3, due: fixtureDate, reps: 1, lapses: 0,
          last_review: fixtureDate, taught_at: fixtureDate, first_test_at: fixtureDate,
          last_error_type: "usage", created: fixtureDate, suspended: false, source: "test",
        });
      }
      bumpRevision(db);
    });
    const soft = run(["due", "--date", fixtureDate]);
    assert(soft.review_count >= 120);
    assert.equal(soft.adaptive_load.vocabulary, 20);
    assert.equal(soft.adaptive_load.kanji, 5);

    withTransaction(db, () => {
      for (let index = 1; index <= 80; index++) {
        saveCard(db, {
          id: `backlog-hard-${index}`, deck: "line_error", card_type: "error",
          front: `추가 복습 오류 ${index}`, back: "정답: 복습", tags: ["line_error", "actual"],
          state: "review", interval: 1, ease: 2.3, due: fixtureDate, reps: 1, lapses: 0,
          last_review: fixtureDate, taught_at: fixtureDate, first_test_at: fixtureDate,
          last_error_type: "usage", created: fixtureDate, suspended: false, source: "test",
        });
      }
      bumpRevision(db);
    });
    const hard = run(["due", "--date", fixtureDate]);
    assert(hard.review_count >= 200);
    assert.equal(hard.adaptive_load.vocabulary, 0);
    assert.equal(hard.study_count, 0);
  });
});

test("recent accuracy below 70 percent stops all new teaching", async () => {
  await withFixture(async ({ run, db }) => {
    withTransaction(db, () => {
      insertSession(db, {
        date_time_kst: timestampKst(), environment: "PC 모드", session_no: 1, week: 1,
        topic: "low accuracy guard", duration_min: 30, accuracy_percent: 60, completed: true,
      });
      bumpRevision(db);
    });
    const due = run(["due", "--date", fixtureDate]);
    assert.equal(due.adaptive_load.vocabulary, 0);
    assert.equal(due.adaptive_load.kanji, 0);
    assert.equal(due.adaptive_load.grammar, 0);
    assert.equal(due.study_count, 0);
  });
});

test("unreviewed regular content is blocked from the teaching pool", async () => {
  await withFixture(async ({ run, db }) => {
    withTransaction(db, () => {
      saveCard(db, {
        id: "vocab-unreviewed-001", deck: "vocabulary", card_type: "recognition",
        front: "未検収", back: "뜻: 미검수", tags: ["week01", "day001"], state: "new",
        interval: 0, ease: 2.5, due: fixtureDate, reps: 0, lapses: 0,
        last_review: null, taught_at: null, first_test_at: null, last_error_type: null,
        created: fixtureDate, suspended: false, source: "test",
      });
      bumpRevision(db);
    });
    const due = run(["due", "--date", fixtureDate]);
    assert(!due.study_cards.some((card) => card.id === "vocab-unreviewed-001"));
  });
});

test("calendar time does not skip unfinished curriculum weeks", async () => {
  await withFixture(async ({ run }) => {
    const due = run(["due", "--date", "2026-08-17"]);
    assert.equal(due.curriculum_week, 1);
    assert.equal(due.active_curriculum_day, 1);
    assert(due.study_cards.every((card) => !card.tags?.some((tag) => /^day\d{3}$/u.test(tag)) || card.tags.includes("day001")));
  });
});

test("future-day progress is preserved but hidden until the current day is complete", async () => {
  await withFixture(async ({ run, db }) => {
    const future = getCard(db, "vocab-w02-001");
    future.state = "learning";
    future.due = fixtureDate;
    future.taught_at = fixtureDate;
    saveCard(db, future);
    bumpRevision(db);

    const due = run(["due", "--date", "2026-08-17"]);
    assert.equal(due.curriculum_session, 1);
    assert.equal(due.active_curriculum_day, 1);
    assert.equal(due.study_cards.some((card) => card.id === future.id), false);
    assert.equal(due.test_cards.some((card) => card.id === future.id), false);

    const preserved = getCard(db, future.id);
    assert.equal(preserved.state, "learning");
    assert.equal(preserved.taught_at, fixtureDate);
  });
});

test("Friday keeps regular teaching, excludes sample errors, and adds real errors", async () => {
  await withFixture(async ({ run, db }) => {
    withTransaction(db, () => {
      saveCard(db, {
        id: "line-error-real-new",
        deck: "line_error",
        card_type: "error",
        front: "실제 새 오류",
        back: "정답: 실제 정답",
        tags: ["line_error", "actual"],
        state: "new",
        interval: 0,
        ease: 2.5,
        due: "2026-07-31",
        reps: 0,
        lapses: 0,
        last_review: null,
        taught_at: null,
        first_test_at: null,
        last_error_type: null,
        created: fixtureDate,
        suspended: false,
        source: "test",
      });
      bumpRevision(db);
    });
    const friday = run(["due", "--date", "2026-07-31"]);
    assert(friday.study_cards.some((card) => card.deck === "vocabulary"));
    assert(friday.study_cards.some((card) => card.deck === "kanji"));
    assert(friday.study_cards.some((card) => card.deck === "grammar"));
    assert(friday.study_cards.some((card) => card.id === "line-error-real-new"));
    assert(!friday.study_cards.some((card) => card.id === "line-error-sample-001"));
  });
});

test("card mutation and review event commit together in SQLite", async () => {
  await withFixture(async ({ run, db }) => {
    const id = run(["due", "--date", fixtureDate]).study_cards.find((card) => card.deck === "vocabulary").id;
    run(["teach", "--id", id, "--date", fixtureDate]);
    const card = getCard(db, id);
    const event = db.prepare("SELECT event FROM reviews WHERE card_id=? ORDER BY id DESC LIMIT 1").get(id);
    assert.equal(card.state, "learning");
    assert.equal(event.event, "teach");
  });
});

test("FSRS reviews one vocabulary skill at a time and buries siblings for the day", async () => {
  await withFixture(async ({ run, db }) => {
    const id = "vocab-w01-001";
    withTransaction(db, () => {
      const card = getCard(db, id);
      saveCard(db, {
        ...card, state: "review", due: fixtureDate, interval: 1, reps: 1,
        taught_at: "2026-07-24", first_test_at: "2026-07-24", last_review: "2026-07-24",
      });
      for (const skill of ["reading", "meaning", "form"]) {
        saveMemoryState(db, {
          card_id: id, skill, fsrs_state: 0, due_at: "2026-07-27T03:00:00.000Z",
          stability: 0, difficulty: 0, elapsed_days: 0, scheduled_days: 1,
          learning_steps: 0, reps: 1, lapses: 0, last_review_at: "2026-07-24T03:00:00.000Z",
          confirmed_successes: 1, provisional: 1, bootstrap: 1,
          scheduler_version: "legacy-bootstrap", legacy_due: fixtureDate,
        });
      }
      bumpRevision(db);
    });

    const before = run(["due", "--date", fixtureDate]);
    const selected = before.test_cards.find((card) => card.id === id);
    assert(selected);
    assert(["reading", "meaning", "form"].includes(selected.review_skill));

    const rated = run([
      "rate", "--id", id, "--rating", "easy", "--date", fixtureDate,
      "--memory-skill", selected.review_skill,
      "--skill", selected.review_skill === "meaning" ? "meaning-input" : `${selected.review_skill}-input`,
    ]);
    assert.equal(rated.effective_rating, "good");
    assert.equal(run(["due", "--date", fixtureDate]).test_cards.some((card) => card.id === id), false);
    assert.equal(run(["due", "--date", "2026-07-28"]).test_cards.some((card) => card.id === id), true);
  });
});
