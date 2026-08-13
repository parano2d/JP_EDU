import path from "node:path";
import {
  bumpRevision,
  courseProgress,
  exportCompatibility,
  getRuntimeState,
  getSettings,
  insertCheckpoint,
  listCards,
  openDatabase,
  projectRoot,
  recentAccuracy,
  setRuntimeState,
  timestampKst,
  todayKst,
  verifyCompatibility,
  withTransaction,
} from "../data/store.mjs";
import { buildDueSelection, cardWeek, isStudyDay } from "../srs/policy.mjs";

const runtimeRoot = path.resolve(process.env.NIHONGO_COACH_PROJECT_ROOT || projectRoot);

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

function normalizeMode(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (["pc", "pc 모드", "pc모드"].includes(normalized)) return "PC 모드";
  if (["mobile", "모바일", "모바일 모드", "모바일모드"].includes(normalized)) return "모바일 모드";
  throw new Error("Mode must be PC 모드 or 모바일 모드");
}

function context(db, date) {
  const progress = courseProgress(db);
  const settings = getSettings(db);
  const accuracy = recentAccuracy(db, settings.adaptive_accuracy_window);
  const cards = listCards(db);
  const selection = buildDueSelection({ cards, settings, date, currentWeek: progress.current_week, accuracy });
  const checkpoint = db.prepare("SELECT * FROM checkpoints ORDER BY id DESC LIMIT 1").get() || null;
  return { progress, settings, accuracy, cards, selection, checkpoint, active: getRuntimeState(db, "active_session", null) };
}

function checkpointPublic(row) {
  return row ? {
    saved_at: row.saved_at,
    date: row.date,
    mode: row.mode,
    step: row.step,
    label: row.label,
    minutes_spent: row.minutes_spent,
    complete: Boolean(row.complete),
  } : null;
}

function reportMode(db, mode, date) {
  const state = context(db, date);
  const recommended = state.active && state.active.mode === mode
    ? "저장점 이어서"
    : state.selection.studyCards.length === 0 && state.selection.testCards.length === 0
      ? "오늘 일정 확인"
      : "진도 시작";
  return {
    anchor: mode,
    date,
    latest_savepoint: checkpointPublic(state.checkpoint),
    active_session: state.active,
    progress: {
      completed_sessions: state.progress.completed_sessions,
      total_sessions: state.progress.total_sessions,
      current_week: state.progress.current_week,
      next_session: state.progress.next_session,
      position_in_week: state.progress.position_in_week,
    },
    today: {
      study_day: state.selection.study_day,
      due_reviews: state.selection.reviews.length,
      first_tests: state.selection.firstTests.length,
      new_teaching: state.selection.studyCards.length,
      adaptive_load: state.selection.adaptive,
    },
    recommended,
    guidance: mode === "PC 모드"
      ? "100일 목표형: 만기 복습 → 어휘 10개 블록 → 연계 한자 → 문법 → 엄격 테스트; 일일 총 3~5시간 분할 가능"
      : "100일 목표형 모바일 보조: 만기·첫 테스트 우선 → 남은 어휘 블록·한자 → 오답 재학습",
    choices: ["진도 시작", "오늘 복습만", state.active ? "저장점 이어서" : "오늘 계획 보기"],
    wait_for_user_choice: true,
  };
}

function todayReport(db, date) {
  const state = context(db, date);
  return {
    date,
    study_day: state.selection.study_day,
    curriculum: {
      week: state.progress.current_week,
      session: state.progress.next_session,
      position_in_week: state.progress.position_in_week,
    },
    adaptive_load: state.selection.adaptive,
    recent_accuracy: state.accuracy,
    test_cards: state.selection.testCards.map((card) => ({ id: card.id, deck: card.deck, front: card.front, state: card.state, due: card.due })),
    study_cards: state.selection.studyCards.map((card) => ({ id: card.id, deck: card.deck, front: card.front, back: card.back, due: card.due })),
    sequence: ["만기 복습", "신규 교습", "힌트 연습", "첫 테스트", "오답 재학습", "재시험"],
    finish_command: "학습종료",
  };
}

function weekReport(db) {
  const state = context(db, todayKst());
  const week = state.progress.current_week;
  const weekCards = state.cards.filter((card) => cardWeek(card) === week && !card.suspended);
  const states = Object.fromEntries(["new", "learning", "review", "relearning"].map((name) => [name, weekCards.filter((card) => card.state === name).length]));
  const firstSession = (week - 1) * state.settings.sessions_per_week + 1;
  const lastSession = firstSession + state.settings.sessions_per_week - 1;
  const sessions = db.prepare("SELECT * FROM sessions WHERE completed=1 AND session_no BETWEEN ? AND ? ORDER BY session_no").all(firstSession, lastSession);
  return {
    week,
    course_completion: `${state.progress.completed_sessions}/${state.progress.total_sessions}`,
    sessions_completed_this_week: sessions.length,
    sessions_target: state.settings.sessions_per_week,
    card_inventory: {
      total: weekCards.length,
      vocabulary: weekCards.filter((card) => card.deck === "vocabulary").length,
      grammar: weekCards.filter((card) => card.deck === "grammar").length,
      states,
    },
    accuracy: sessions.filter((row) => row.accuracy_percent !== null).map((row) => row.accuracy_percent),
    rule: "달력 날짜가 지나도 미완료 회차를 건너뛰지 않고 현재 주차에 유지",
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const date = args.date || todayKst();
  const db = openDatabase({ dbPath: args.db });
  try {
    if (args.command === "help") {
      console.log("Commands: mode --mode PC|mobile | today | week | start --mode PC|mobile [--label TEXT] | checkpoint --mode PC|mobile --step N --label TEXT --minutes N [--complete]");
      return;
    }
    if (args.command === "mode") {
      console.log(JSON.stringify(reportMode(db, normalizeMode(args.mode), date), null, 2));
      return;
    }
    if (args.command === "today") {
      console.log(JSON.stringify(todayReport(db, date), null, 2));
      return;
    }
    if (args.command === "week") {
      console.log(JSON.stringify(weekReport(db), null, 2));
      return;
    }
    if (args.command === "start") {
      const mode = normalizeMode(args.mode);
      if (!isStudyDay(date)) throw new Error("토·일요일에는 정규 학습 세션을 시작하지 않습니다");
      const progress = courseProgress(db);
      const active = {
        started_at: timestampKst(),
        date,
        mode,
        week: progress.current_week,
        session_no: progress.next_session,
        step: 1,
        label: args.label || "만기 복습 시작",
      };
      withTransaction(db, () => {
        setRuntimeState(db, "active_session", active);
        bumpRevision(db);
      });
      exportCompatibility(db, { root: runtimeRoot });
      verifyCompatibility(db, { root: runtimeRoot });
      console.log(JSON.stringify({ ok: true, active_session: active }, null, 2));
      return;
    }
    if (args.command === "checkpoint") {
      const mode = normalizeMode(args.mode);
      if (!args.step || !args.label) throw new Error("checkpoint requires --mode, --step and --label");
      const checkpoint = {
        saved_at: timestampKst(),
        date,
        mode,
        step: Number(args.step),
        label: args.label,
        minutes_spent: Number(args.minutes || 0),
        complete: Boolean(args.complete),
      };
      withTransaction(db, () => {
        insertCheckpoint(db, checkpoint);
        setRuntimeState(db, "active_session", checkpoint.complete ? null : {
          started_at: getRuntimeState(db, "active_session", {})?.started_at || checkpoint.saved_at,
          date,
          mode,
          week: courseProgress(db).current_week,
          session_no: courseProgress(db).next_session,
          step: checkpoint.step,
          label: checkpoint.label,
        });
        bumpRevision(db);
      });
      exportCompatibility(db, { root: runtimeRoot });
      const exports = verifyCompatibility(db, { root: runtimeRoot });
      console.log(JSON.stringify({ ok: true, checkpoint, exports }, null, 2));
      return;
    }
    throw new Error(`Unknown command: ${args.command}`);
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
