import fs from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const mode = process.argv[2] ?? "inspect";
const args = {};
for (let index = 3; index < process.argv.length; index++) {
  const token = process.argv[index];
  if (!token.startsWith("--")) continue;
  const key = token.slice(2).replaceAll("-", "_");
  const next = process.argv[index + 1];
  if (next && !next.startsWith("--")) {
    args[key] = next;
    index++;
  } else args[key] = true;
}

const workspaceRoot = path.resolve(import.meta.dirname, "..", "..");
const projectRoot = path.resolve(process.env.NIHONGO_COACH_PROJECT_ROOT || path.join(workspaceRoot, "outputs", "nihongo-coach"));
const workbookPath = path.join(projectRoot, "N3_100일_학습관리표.xlsx");
const databasePath = path.join(projectRoot, "data", "nihongo-coach.db");
const previewDir = path.join(import.meta.dirname, "previews-100day");

const COLORS = {
  navy: "#163B57",
  teal: "#287F73",
  sky: "#DDF2F7",
  pale: "#F5FAFC",
  amber: "#F2C14E",
  red: "#FDE2E2",
  green: "#DDF3E4",
  gray: "#5E6B75",
  line: "#CBD5DC",
  white: "#FFFFFF",
};

function parseJson(value, fallback) {
  try { return JSON.parse(value); } catch { return fallback; }
}

function databaseSnapshot() {
  const db = new DatabaseSync(databasePath, { readOnly: true });
  try {
    const revision = Number(db.prepare("SELECT value FROM metadata WHERE key='db_revision'").get()?.value || 0);
    const metadata = Object.fromEntries(db.prepare("SELECT key,value FROM metadata").all().map((row) => [row.key, row.value]));
    const settings = parseJson(metadata.settings, {});
    const cards = db.prepare("SELECT * FROM cards ORDER BY id").all().map((row) => ({
      ...row,
      tags: parseJson(row.tags_json, []),
      suspended: Boolean(row.suspended),
    }));
    const sessions = db.prepare("SELECT * FROM sessions WHERE completed=1 AND session_no > 0 ORDER BY session_no,id").all();
    return { revision, metadata, settings, cards, sessions };
  } finally { db.close(); }
}

function line(back, label) {
  return String(back || "").split(/\r?\n/).find((item) => item.startsWith(`${label}:`))?.slice(label.length + 1).trim() || "";
}

function asDate(iso) { return new Date(`${iso}T00:00:00Z`); }

function addWeekdays(startIso, count) {
  const dates = [];
  const cursor = asDate(startIso);
  while (dates.length < count) {
    const day = cursor.getUTCDay();
    if (day >= 1 && day <= 5) dates.push(new Date(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function vocabPhase(day) {
  if (day <= 30) return "N4 기반·생활 핵심 1,200";
  if (day <= 75) return "N3 핵심 1,800";
  if (day <= 90) return "N2 연결 600";
  return "실전·개인화 400";
}

function kanjiPhase(day) {
  if (day <= 30) return "기초 300자";
  if (day <= 65) return "N3 핵심 350자";
  if (day <= 90) return "N2 연결 250자";
  return "실전·개인화 100자";
}

const weekThemes = [
  "생활 외래어·기초 시제", "시간·이동·조사", "업무·학습·보통체", "경험·관계·수수",
  "상태·준비·완료", "조건·규칙·조언", "시간·단계·변화", "목적·이유·결과",
  "대조·양보·비교", "추측·외관·정보", "제한·강조·정도", "사회·서비스·관계",
  "논리 연결·문단", "격식 표현·공공 정보", "경향·과정·추세", "업무 문제 해결·N2 연결",
  "추상어·복합어·N2 연결", "바꿔 말하기·문맥 용법", "LINE 실전·개인 취약", "전범위 통합·숙달 판정",
];

function styleTitle(sheet, range, title) {
  range.merge();
  range.values = [[title]];
  range.format = { fill: COLORS.navy, font: { bold: true, color: COLORS.white, size: 16 }, verticalAlignment: "center" };
  range.format.rowHeight = 30;
  sheet.showGridLines = false;
}

function styleHeader(range) {
  range.format = {
    fill: COLORS.teal,
    font: { bold: true, color: COLORS.white },
    horizontalAlignment: "center",
    verticalAlignment: "center",
    wrapText: true,
    borders: { preset: "inside", style: "thin", color: COLORS.line },
  };
  range.format.rowHeight = 30;
}

function styleBody(range) {
  range.format = {
    verticalAlignment: "center",
    wrapText: true,
    borders: { insideHorizontal: { style: "thin", color: "#E3E9ED" } },
  };
}

function stripe(sheet, startRow, endRow, endCol) {
  for (let row = startRow; row <= endRow; row += 2) sheet.getRangeByIndexes(row - 1, 0, 1, endCol).format.fill = COLORS.sky;
}

function buildGuide(workbook, snapshot) {
  const sheet = workbook.worksheets.getItem("안내");
  styleTitle(sheet, sheet.getRange("A1:F1"), "JLPT N3 · 100일 완성 학습 관리표");
  sheet.getRange("A3:B11").values = [
    ["항목", "운영 기준"], ["목표", "어휘 4,000개·한자 1,000자·N3 문법·독해"],
    ["표준 기간", "월~금 100학습일(20주)"], ["표준 일일량", "어휘 40·한자 10·문법 2"],
    ["예상 시간", "일 3~5시간, 여러 PC·모바일 세션으로 분할"], ["완료 원칙", "100일은 목표선; 숙달 미달 시 자동 연장"],
    ["평가 방식", "교습→힌트 연습→엄격 테스트→오답 재학습"], ["음성", "듣기·말하기·발음 평가는 사용하지 않음"],
    ["단일 원본", `data/nihongo-coach.db · revision ${snapshot.revision}`],
  ];
  styleHeader(sheet.getRange("A3:B3")); styleBody(sheet.getRange("A4:B11"));
  sheet.getRange("D3:E10").values = [
    ["진도 지표", "현재 값"], ["완료 학습일", null], ["전체 학습일", 100], ["진행률", null],
    ["완료분 목표 어휘", null], ["완료분 목표 한자", null], ["평균 정확도", null], ["검수 완료 콘텐츠", `어휘 ${snapshot.metadata.content_vocab_count || 0}·한자 ${snapshot.metadata.content_kanji_count || 0}·문법 ${snapshot.metadata.content_grammar_count || 0}`],
  ];
  sheet.getRange("E4").formulas = [["=COUNTIF('100일 계획'!N4:N103,\"완료\")"]];
  sheet.getRange("E6").formulas = [["=E4/E5"]];
  sheet.getRange("E7").formulas = [["=SUMIF('100일 계획'!N4:N103,\"완료\",'100일 계획'!F4:F103)"]];
  sheet.getRange("E8").formulas = [["=SUMIF('100일 계획'!N4:N103,\"완료\",'100일 계획'!H4:H103)"]];
  sheet.getRange("E9").formulas = [["=IFERROR(AVERAGE('100일 계획'!O4:O103),0)"]];
  styleHeader(sheet.getRange("D3:E3")); styleBody(sheet.getRange("D4:E10"));
  sheet.getRange("E6:E6").format.numberFormat = "0.0%";
  sheet.getRange("E9:E9").format.numberFormat = "0.0%";
  sheet.getRange("A13:F13").merge(); sheet.getRange("A13").values = [["콘텐츠 품질 게이트: JLPT 적합 35% · BCCWJ 빈도 25% · 실용도 20% · 한자 확장 10% · 개인 관련성 10%"]];
  sheet.getRange("A13:F13").format = { fill: COLORS.amber, font: { bold: true, color: "#3B2F00" }, wrapText: true };
  sheet.getRange("A15:F18").values = [
    ["운영", "만기 SRS를 먼저 처리하고 어휘는 10개씩 네 블록으로 교습", null, null, null, null],
    ["자동 조절", "기본 40/10, 우수 48/12, 복습 120장 이상 20/5, 200장 이상 또는 최근 정답률 70% 미만 신규 0", null, null, null, null],
    ["검수", "content-reviewed 표시가 없는 단어·한자·문법은 정규 교습에서 자동 제외", null, null, null, null],
    ["주말", "토·일은 정규 신규 과제 없음; 원하는 경우 만기 복습만", null, null, null, null],
  ];
  sheet.getRange("B15:F18").merge(true); styleBody(sheet.getRange("A15:F18"));
  sheet.getRange("A:A").format.columnWidth = 16; sheet.getRange("B:B").format.columnWidth = 46;
  sheet.getRange("C:C").format.columnWidth = 3; sheet.getRange("D:D").format.columnWidth = 20; sheet.getRange("E:E").format.columnWidth = 24; sheet.getRange("F:F").format.columnWidth = 3;
}

function buildRoadmap(workbook, dates) {
  const sheet = workbook.worksheets.getItem("20주 로드맵");
  styleTitle(sheet, sheet.getRange("A1:H1"), "20주 · 100학습일 로드맵");
  sheet.getRange("A3:H3").values = [["주차", "기간", "어휘 단계", "한자 단계", "주제·문법 기능", "어휘", "한자", "문법"]];
  const rows = [];
  for (let week = 1; week <= 20; week++) {
    const first = dates[(week - 1) * 5].toISOString().slice(0, 10);
    const last = dates[week * 5 - 1].toISOString().slice(0, 10);
    const middleDay = week * 5 - 2;
    rows.push([week, `${first}~${last}`, vocabPhase(middleDay), kanjiPhase(middleDay), weekThemes[week - 1], 200, 50, 10]);
  }
  sheet.getRange("A4:H23").values = rows; styleHeader(sheet.getRange("A3:H3")); styleBody(sheet.getRange("A4:H23")); stripe(sheet, 4, 23, 8);
  sheet.freezePanes.freezeRows(3);
  [8, 23, 25, 21, 34, 10, 10, 10].forEach((width, i) => sheet.getRangeByIndexes(0, i, 23, 1).format.columnWidth = width);
}

function buildDaily(workbook, snapshot, dates) {
  const sheet = workbook.worksheets.getItem("100일 계획");
  styleTitle(sheet, sheet.getRange("A1:P1"), "100일 일별 학습 계획 · 월~금");
  sheet.getRange("A3:P3").values = [["날짜", "Day", "주차", "요일", "어휘 단계", "어휘", "품사 비율", "한자", "문법", "독해", "권장 분할", "콘텐츠 상태", "SRS 운영", "진행", "정확도", "세션 메모"]];
  const sessionByNumber = new Map(snapshot.sessions.map((row) => [Number(row.session_no), row]));
  const weekday = ["일", "월", "화", "수", "목", "금", "토"];
  const rows = dates.map((date, index) => {
    const day = index + 1;
    const session = sessionByNumber.get(day);
    const reviewed = day <= Number(snapshot.metadata.content_reviewed_days || 0);
    return [date, day, Math.ceil(day / 5), weekday[date.getUTCDay()], vocabPhase(day), 40, "명16·동12·형4·부4·する4", 10, 2,
      day <= 20 ? "짧은 문장 1개" : day <= 60 ? "단문→중문 1개" : "N3형 독해 1개",
      "어휘 10×4 + 한자·문법·독해", reviewed ? "검수 완료" : "검수 전—교습 금지",
      "만기→교습→힌트→엄격 테스트→오답", session ? "완료" : "미학습",
      session?.accuracy_percent == null ? null : Number(session.accuracy_percent) / 100,
      session ? `${session.environment} · ${session.topic} · ${session.duration_min}분${session.focus_next ? ` · 다음: ${session.focus_next}` : ""}` : ""];
  });
  sheet.getRange("A4:P103").values = rows; styleHeader(sheet.getRange("A3:P3")); styleBody(sheet.getRange("A4:P103")); stripe(sheet, 4, 103, 16);
  sheet.getRange("A4:A103").format.numberFormat = "yyyy-mm-dd"; sheet.getRange("O4:O103").format.numberFormat = "0.0%";
  sheet.getRange("L4:L103").conditionalFormats.add("containsText", { text: "검수 전", format: { fill: COLORS.red, font: { color: "#8A1C1C", bold: true } } });
  sheet.getRange("N4:N103").conditionalFormats.add("containsText", { text: "완료", format: { fill: COLORS.green, font: { color: "#176B3A", bold: true } } });
  sheet.freezePanes.freezeRows(3); sheet.freezePanes.freezeColumns(4);
  [13, 7, 7, 7, 24, 8, 24, 8, 8, 18, 29, 20, 34, 10, 11, 40].forEach((width, i) => sheet.getRangeByIndexes(0, i, 103, 1).format.columnWidth = width);
}

function buildCardSheet(workbook, name, title, headers, rows, widths) {
  const sheet = workbook.worksheets.getItem(name);
  const endCol = String.fromCharCode(64 + headers.length);
  styleTitle(sheet, sheet.getRange(`A1:${endCol}1`), title);
  sheet.getRange(`A3:${endCol}3`).values = [headers]; styleHeader(sheet.getRange(`A3:${endCol}3`));
  if (rows.length) {
    sheet.getRange(`A4:${endCol}${3 + rows.length}`).values = rows;
    styleBody(sheet.getRange(`A4:${endCol}${3 + rows.length}`)); stripe(sheet, 4, 3 + rows.length, headers.length);
  }
  sheet.freezePanes.freezeRows(3);
  widths.forEach((width, i) => sheet.getRangeByIndexes(0, i, Math.max(4, 3 + rows.length), 1).format.columnWidth = width);
  return sheet;
}

function buildCards(workbook, snapshot) {
  const active = snapshot.cards.filter((card) => !card.suspended);
  const vocab = active.filter((card) => card.deck === "vocabulary").map((card) => [card.id, card.front, line(card.back, "히라가나 읽기") || line(card.back, "읽기"), line(card.back, "한국어식 발음"), line(card.back, "품사"), line(card.back, "뜻"), line(card.back, "예문"), card.state, asDate(card.due), card.reps, card.tags.includes("content-reviewed") ? "검수" : "차단"]);
  const vs = buildCardSheet(workbook, "단어 기록", "검수 단어·SRS 기록", ["ID", "표기", "읽기", "한국어 발음", "품사", "뜻", "예문", "상태", "다음 복습", "평가", "품질"], vocab, [18, 18, 18, 18, 14, 24, 36, 12, 14, 9, 10]);
  if (vocab.length) vs.getRange(`I4:I${3 + vocab.length}`).format.numberFormat = "yyyy-mm-dd";
  const kanji = active.filter((card) => card.deck === "kanji").map((card) => [card.id, card.front, line(card.back, "뜻"), line(card.back, "음독"), line(card.back, "훈독"), line(card.back, "핵심 단어"), line(card.back, "단어 뜻"), card.state, asDate(card.due), card.reps, card.tags.includes("content-reviewed") ? "검수" : "차단"]);
  const ks = buildCardSheet(workbook, "한자 기록", "검수 한자·연계 어휘 기록", ["ID", "한자", "한국어 뜻", "음독", "훈독", "핵심 단어", "단어 뜻", "상태", "다음 복습", "평가", "품질"], kanji, [18, 9, 18, 16, 16, 25, 20, 12, 14, 9, 10]);
  if (kanji.length) ks.getRange(`I4:I${3 + kanji.length}`).format.numberFormat = "yyyy-mm-dd";
  const grammar = active.filter((card) => card.deck === "grammar").map((card) => [card.id, card.front, line(card.back, "기능"), line(card.back, "접속"), line(card.back, "차이") || line(card.back, "주의") || line(card.back, "대조"), line(card.back, "예문"), card.state, asDate(card.due), card.reps, card.tags.includes("content-reviewed") ? "검수" : "차단"]);
  const gs = buildCardSheet(workbook, "문법 기록", "검수 문법·문형 기록", ["ID", "문형", "기능", "접속", "구별·주의", "예문", "상태", "다음 복습", "평가", "품질"], grammar, [18, 24, 24, 24, 30, 36, 12, 14, 9, 10]);
  if (grammar.length) gs.getRange(`H4:H${3 + grammar.length}`).format.numberFormat = "yyyy-mm-dd";
}

function buildSrs(workbook, snapshot) {
  const sheet = workbook.worksheets.getItem("Remote SRS");
  styleTitle(sheet, sheet.getRange("A1:F1"), "Remote 텍스트 교습 · 능동 회상 · 간격 반복");
  sheet.getRange("A3:F8").values = [
    ["구분", "기본", "확장", "완화", "중단", "비고"],
    ["어휘", 40, 48, 20, 0, "10개씩 블록 교습"], ["한자", 10, 12, 5, 0, "당일 어휘와 연결"], ["문법", 2, 2, 2, 0, "형태·기능·대조"],
    ["조건", "복습<120", "최근 3회≥85%", "복습≥120", "복습≥200 또는 최근<70%", "금요일도 신규 유지"],
    ["품질", "content-reviewed", "content-reviewed", "content-reviewed", "신규 없음", "미검수 카드 자동 제외"],
  ];
  styleHeader(sheet.getRange("A3:F3")); styleBody(sheet.getRange("A4:F8"));
  sheet.getRange("A10:F15").values = [
    ["학습 순환", "1", "2", "3", "4", "5"],
    ["순서", "만기 복습", "어휘 10개 교습", "힌트 연습", "엄격 테스트", "오답 재학습"],
    ["하루 구성", "어휘 블록×4", "한자 10", "문법 2", "독해 1", "체크포인트"],
    ["Again", "회상 실패", "오류 분류", "짧은 재설명", "유사 문제", "5장 뒤 재시험"],
    ["Good", "정확히 회상", "새 카드 2평일", "복습 간격×2.2", "문맥 확인", "기본 판정"],
    ["Easy", "즉시 완전 회상", "새 카드 4평일", "복습 간격×3.2", "문맥도 정확", "과용 금지"],
  ];
  styleHeader(sheet.getRange("A10:F10")); styleBody(sheet.getRange("A11:F15"));
  sheet.getRange("A17:F21").values = [
    ["저장 구조", "원본", "파생 1", "파생 2", "파생 3", "현재"],
    ["데이터", "nihongo-coach.db", "cards.json", "review-log.jsonl", "handoff.md", `revision ${snapshot.revision}`],
    ["학습종료", "세션 저장", "체크포인트", "내보내기", "관리표 재생성", "해시 검증"],
    ["모드", "PC 모드", "모바일 모드", "텍스트 전용", "동일 DB", "음성 평가 없음"],
    ["완료", "100일 목표", "숙달 기준 확인", "미달 영역 연장", "오답 유지", "장기 복습"],
  ];
  styleHeader(sheet.getRange("A17:F17")); styleBody(sheet.getRange("A18:F21"));
  [18, 24, 24, 24, 30, 28].forEach((width, i) => sheet.getRangeByIndexes(0, i, 21, 1).format.columnWidth = width);
}

function buildMock(workbook) {
  const rows = Array.from({ length: 10 }, (_, i) => [null, i < 2 ? "미니 모의" : "전범위", null, null, null, null, null, null, ""]);
  buildCardSheet(workbook, "모의고사", "JLPT N3 모의고사 기록", ["날짜", "유형", "언어지식 /60", "독해 /60", "청해 /60", "총점 /180", "공식 기준", "내부 안정권", "오답 핵심"], rows, [14, 14, 14, 12, 12, 13, 18, 18, 38]);
}

function buildSources(workbook) {
  const rows = [
    ["JLPT N3 능력 수준", "목표 수준·텍스트 이해 기준", "https://www.jlpt.jp/about/levelsummary.html"],
    ["JLPT N3 출제 기능", "한자 읽기·표기·문맥·재진술·용법", "https://www.jlpt.jp/e/guideline/pdf/n3_e.pdf"],
    ["JLPT 공식 안내서", "공식 고정 단어·한자·문법 목록 미제공 확인", "https://www.jlpt.jp/e/reference/pdf/guidebook_s_e.pdf"],
    ["NINJAL BCCWJ 빈도표", "일본어 코퍼스 빈도 근거", "https://clrd.ninjal.ac.jp/bccwj/en/freq-list.html"],
  ];
  buildCardSheet(workbook, "출처", "공식 기준과 콘텐츠 선정 출처", ["자료", "활용 내용", "URL"], rows, [28, 45, 62]);
}

function buildWorkbook(snapshot) {
  const workbook = Workbook.create();
  for (const name of ["안내", "20주 로드맵", "100일 계획", "단어 기록", "한자 기록", "문법 기록", "Remote SRS", "모의고사", "출처"]) {
    workbook.worksheets.add(name);
  }
  const dates = addWeekdays(snapshot.settings.course_start || "2026-07-27", 100);
  buildGuide(workbook, snapshot); buildRoadmap(workbook, dates); buildDaily(workbook, snapshot, dates);
  buildCards(workbook, snapshot); buildSrs(workbook, snapshot); buildMock(workbook); buildSources(workbook);
  return workbook;
}

async function save(workbook) {
  const output = await SpreadsheetFile.exportXlsx(workbook);
  await output.save(workbookPath);
  await fs.rm(`${workbookPath}.inspect.ndjson`, { force: true });
}

const snapshot = databaseSnapshot();
if (mode === "sync-session") {
  if (!args.payload) throw new Error("sync-session requires --payload PATH");
  const payload = JSON.parse(await fs.readFile(path.resolve(args.payload), "utf8"));
  if (Number(payload.db_revision) !== snapshot.revision) throw new Error(`Payload revision ${payload.db_revision} != database revision ${snapshot.revision}`);
}
const workbook = buildWorkbook(snapshot);

if (mode === "update" || mode === "sync-session") {
  await save(workbook);
  console.log(JSON.stringify({ ok: true, workbook: workbookPath, db_revision: snapshot.revision, sessions: snapshot.sessions.length }));
} else if (mode === "inspect") {
  console.log((await workbook.inspect({ kind: "workbook,sheet,table,formula", maxChars: 16000, tableMaxRows: 10, tableMaxCols: 16 })).ndjson);
} else if (mode === "verify") {
  const checks = [];
  for (const [sheetId, range] of [["안내", "A1:F18"], ["20주 로드맵", "A1:H23"], ["100일 계획", "A1:P12"], ["단어 기록", "A1:K12"], ["한자 기록", "A1:K12"], ["문법 기록", "A1:J12"], ["Remote SRS", "A1:F21"], ["모의고사", "A1:I13"], ["출처", "A1:C7"]]) {
    checks.push((await workbook.inspect({ kind: "table", sheetId, range, include: "values,formulas", tableMaxRows: 24, tableMaxCols: 16, maxChars: 7000 })).ndjson);
  }
  checks.push((await workbook.inspect({ kind: "match", searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A", options: { useRegex: true, maxResults: 300 }, summary: "formula error scan", maxChars: 5000 })).ndjson);
  console.log(checks.join("\n"));
} else if (mode === "render-after") {
  await fs.mkdir(previewDir, { recursive: true });
  for (const sheet of workbook.worksheets.items) {
    const preview = await workbook.render({ sheetName: sheet.name, autoCrop: "all", scale: 0.75, format: "png" });
    const outputPath = path.join(previewDir, `${sheet.name}.png`);
    await fs.writeFile(outputPath, new Uint8Array(await preview.arrayBuffer()));
    console.log(outputPath);
  }
} else throw new Error(`Unknown mode: ${mode}`);
