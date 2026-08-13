"use client";

import { FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { kanaToHangul, toHiragana } from "../coach/content/reading-aids.mjs";
import { arrangePracticeOptions } from "../coach/content/practice-options.mjs";

const API = process.env.NEXT_PUBLIC_NIHONGO_API || "http://127.0.0.1:4174";
const BROWSER_STORAGE_MODE = API === "__JP_N3_BROWSER__";
const STUDY_SESSION_KEY = "jp-n3-edu-study-open";

type Profile = {
  id: number; name: string; goal: string; focus: string; courseStart: string;
  dailyVocabulary: number; dailyKanji: number; archived: boolean;
  createdAt: string; updatedAt: string; lastUsedAt: string;
};
type ProfileSummary = Profile & { testedCards: number; relearningCards: number };
type BackupRecord = {
  ok: boolean; filename: string; bytes?: number; modifiedAt?: string; sha256?: string;
  integrity?: string; cards?: number; profiles?: number; reviews?: number; sessions?: number; error?: string;
};
type ProfileManager = { activeId: number; active: Profile; items: ProfileSummary[]; backups: BackupRecord[] };
type TextAssessment = {
  id: string; title: string; requiredDay: number; timeGuide: string; passage: string; locked: boolean;
  latest: { score: number; total: number; completed_at: string } | null;
  questions: Array<{ id: string; prompt: string; options: string[] }>;
};
type AssessmentManager = { completedDay: number; items: TextAssessment[] };
type AssessmentResult = {
  score: number; total: number; assessmentId: string; title: string;
  details: Array<{ id: string; selected: number; correct: boolean; correctOption: number; explanation: string }>;
};
type PracticalProgress = {
  expressionId: string; viewedCount: number; learnedAt: string | null; testAttempts: number;
  correctCount: number; lastCorrect: boolean | null; updatedAt: string;
};
type PracticalExpression = {
  id: string; expression: string; reading: string; ruby: string; meaning: string;
  category: "compound" | "collocation" | "idiom" | "fixed";
  difficulty: "low" | "medium" | "high"; register: string; pattern: string; note: string;
  example: string; exampleRuby: string; exampleMeaning: string; progress?: PracticalProgress | null;
};
type PracticalQuestion = {
  id: string; kind: "choice" | "input"; expressionId: string; context?: string;
  prompt: string; options?: string[];
};
type PracticalAttempt = {
  id: number; examId: string; difficulty: "low" | "medium" | "high"; score: number;
  total: number; accuracy: number; passed: boolean; completedAt: string;
};
type PracticalExam = {
  id: string; difficulty: "low" | "medium" | "high"; set: number; title: string; guide: string;
  passage: string; questions: PracticalQuestion[]; latest: PracticalAttempt | null;
  bestAccuracy: number | null; attemptCount: number;
};
type PracticalManager = {
  summary: {
    total: number; learned: number; tested: number; remembered: number; weak: number;
    attempts: number; recommendedDifficulty: "low" | "medium" | "high";
  };
  categories: Record<PracticalExpression["category"], string>;
  difficulties: Record<PracticalExpression["difficulty"], {
    label: string; title: string; description: string; contextGuide: string;
  }>;
  expressions: PracticalExpression[];
  exams: PracticalExam[];
};
type PracticalResult = {
  score: number; total: number; accuracy: number; passed: boolean; examId: string; title: string;
  difficulty: "low" | "medium" | "high"; attemptId: number; completedAt: string;
  details: Array<{
    id: string; expressionId: string; response: string; correct: boolean; correctOption: number | null;
    correctAnswer: string; explanation: string; expression: PracticalExpression;
  }>;
};
type TestOption = { id: string; text: string };
type TestPrompt = {
  id: string;
  errorType: string;
  kind: "input" | "choice" | "order";
  mode: string;
  label: string;
  instruction: string;
  goal?: string;
  cueLabel: string;
  cue: string;
  placeholder: string;
  expectedFormat: string;
  hint: string;
  options: TestOption[];
};
type TestAnswer = TestPrompt & { acceptedAnswers: string[]; correctOptionId: string | null };
type Assessment = {
  correct: boolean;
  rating: "again" | "hard" | "good" | "easy";
  memoryLabel: string;
  reason: string;
  matchType: "exact" | "partial" | "incorrect" | "gave_up";
  matchedAnswer: string;
  feedback: {
    label: string;
    basis: string;
    correction: string;
  };
  elapsedMs: number;
  firstActionMs: number;
  typingMs: number;
  hintUsed: boolean;
  retryWithoutReveal?: boolean;
  retryUsed?: boolean;
  thresholds: {
    easyStartMs: number; goodStartMs: number; easyTypingMs: number; goodTypingMs: number;
    easyTotalMs: number; goodTotalMs: number; inputLength: number;
  };
};
type LearningPracticeStep = {
  id: string;
  label: string;
  prompt: string;
  guide: string;
  goal?: string;
  explanation: string;
  options: TestOption[];
  optionPool?: TestOption[];
  correctOptionId: string;
};
type UsageGuide = {
  version: number;
  posCode: string;
  kind: "conjugation" | "connection" | "usage";
  title: string;
  morphologyClass: string;
  groupLabel: string;
  exceptionCode: string | null;
  reviewStatus: string;
  note: string;
  rows: Array<{ form: string; completed: string; formation: string; use: string }>;
  memoryAid?: {
    badge: string; rule: string; formation: string; examples: string[]; caution: string;
  } | null;
};
type KanjiComposition = {
  word: string;
  reading: string;
  pronunciation: string;
  meaning: string;
  readingGroups: Array<{ word: string; reading: string }>;
  characters: Array<{
    character: string;
    readingInWord: string;
    readingGroup: string;
    meaning: string;
    onyomi: string;
    kunyomi: string;
    isTarget: boolean;
    available: boolean;
  }>;
};
type VocabularyRelation = {
  type: "similar" | "opposite";
  word: string;
  reading: string;
  pronunciation: string;
  ruby: string;
  meaning: string;
  note: string;
};
type Card = {
  id: string; deck: string; front: string; state: string; due: string; back?: string;
  prompt?: TestPrompt; test?: TestAnswer; assessment?: Assessment;
  practice?: { steps: LearningPracticeStep[] };
  usageGuide?: UsageGuide | null;
  kanjiComposition?: KanjiComposition | null;
  vocabularyRelations?: VocabularyRelation[];
  firstTestFacet?: "reading" | "meaning" | "form" | null;
  memorySkill?: string | null;
  memoryMature?: boolean;
  memoryStatus?: {
    skill: string;
    dueDate: string;
    confirmedSuccesses: number;
    provisional: boolean;
    bootstrap: boolean;
    retrievability: number;
    scheduledDays: number;
    lapses: number;
  } | null;
};
type DayStatus = {
  day: number;
  expected: Record<"vocabulary" | "kanji" | "grammar", number>;
  available: Record<"vocabulary" | "kanji" | "grammar", number>;
  started: Record<"vocabulary" | "kanji" | "grammar", number>;
  tested: Record<"vocabulary" | "kanji" | "grammar", number>;
  ready: boolean;
  complete: boolean;
};
type ErrorItem = {
  id: number; card_id: string; error_type: string; identified_at: string; resolved_at: string | null;
  note: string | null; deck: string; front: string; state: string; due: string;
};
type Overview = {
  date: string;
  profile: Profile;
  course: {
    completed: number; total: number; week: number; day: number; progress: number;
    readyThrough: number; activeDay: number | null; dayStatus: DayStatus | null; advanceAvailable: boolean;
  };
  today: {
    reviews: number; firstTests: number; newTotal: number; totalActions: number; pendingFacetCards: number;
    byDeck: Record<string, number>; adaptive: { vocabulary: number; kanji: number; grammar: number; reason: string };
    learningProgress: {
      byDeck: Record<string, LessonProgress>;
      firstTests: LessonProgress;
      vocabularyFacets: {
        byFacet: Record<"reading" | "meaning" | "form", { passed: number; total: number; pending: number }>;
        integrated: { passed: number; total: number; pending: number };
      };
    };
  };
  nextAction: { kind: "test" | "teach"; card: Card } | null;
  queue: { tests: Card[]; teaching: Card[] };
  database: {
    counts: Record<string, number>;
    states: Record<string, number>;
    metadata: Record<string, string>;
    checkpoint: { label: string; saved_at: string; complete?: number } | null;
    grammar: {
      target: number;
      loaded: number;
      learned: number;
      skillStats: Record<string, { attempts: number; correct: number }>;
      unresolvedErrors: Record<string, number>;
    };
    wordUsage: {
      profiles: number;
      needsReview: number;
      byPos: Record<string, number>;
      facets: Record<string, number>;
    };
    profiles: { activeId: number; items: ProfileSummary[] };
    reports: {
      progress: {
        completed: number; total: number; nextDay: number; readyThrough: number; currentDay: DayStatus | null;
        days: DayStatus[]; attempts: number; correct: number; accuracy: number | null;
      };
      errors: {
        total: number; unresolved: number; resolved: number;
        byType: Record<string, number>; byDeck: Record<string, number>; items: ErrorItem[];
      };
      mastery: {
        unseen: number; learning: number; settling: number; established: number; mastered: number;
        byDeck: Record<string, { total: number; tested: number; established: number; mastered: number }>;
      };
      contentTrust: {
        total: number; reviewed: number; reviewCoverage: number; usageNeedsReview: number;
        lastAudit: string | null; auditStatus: string;
      };
    };
  };
};

type LessonProgress = { completed: number; total: number; remaining: number; complete: boolean };

type FoundationAttempt = {
  id: number; moduleId: string; setId: string; mode: "full" | "weak"; total: number;
  correct: number; accuracy: number; weakCount: number; completedAt: string;
};
type FoundationReference = { id: string; group: string; label: string; value: string };
type FoundationSet = {
  id: string; title: string; description: string; total: number; reference: FoundationReference[];
  latest: FoundationAttempt | null; bestAccuracy: number | null; attemptCount: number;
};
type FoundationModule = {
  id: string; title: string; japanese: string; icon: string; description: string;
  attempts: number; sets: FoundationSet[];
};
type FoundationManager = { profileId: number; modules: FoundationModule[] };
type FoundationQuestion = { id: string; group: string; cue: string; cueNote: string };
type FoundationDetail = {
  itemId: string; group: string; cue: string; response: string; correctAnswer: string;
  correct: boolean; elapsedMs: number;
};
type FoundationResult = {
  attemptId: number; moduleId: string; setId: string; mode: "full" | "weak";
  total: number; correct: number; accuracy: number; completedAt: string; details: FoundationDetail[];
};

const deckName: Record<string, string> = { vocabulary: "단어", kanji: "한자", grammar: "문법", line_error: "오답" };
const errorTypeName: Record<string, string> = {
  reading: "읽기", meaning: "뜻", form: "표기", particle: "조사", context: "문맥", usage: "용법", input: "입력",
  connection: "접속", nuance: "뉘앙스", word_order: "어순", cohesion: "글 흐름", recall: "회상", expression: "표현",
};

function parseBack(back = "") {
  return back.split("\n").map((line) => {
    const split = line.indexOf(":");
    return split < 0 ? { label: "", value: line } : { label: line.slice(0, split), value: line.slice(split + 1).trim() };
  });
}

function fieldsFromLines(lines: { label: string; value: string }[]) {
  return Object.fromEntries(lines.map((line) => [line.label.trim(), line.value]));
}

function UsageGuideCore({ guide }: { guide: UsageGuide }) {
  return <section className={`usage-guide usage-${guide.kind}`} aria-label={guide.title}>
    <header><div><span>{guide.kind === "conjugation" ? "활용표" : guide.kind === "connection" ? "문장 결합표" : "용법표"}</span><h4>{guide.title}</h4></div><b>{guide.groupLabel}</b></header>
    <div className="usage-table-scroll"><table><colgroup><col className="usage-col-form" /><col className="usage-col-completed" /><col className="usage-col-formation" /><col className="usage-col-purpose" /></colgroup><thead><tr><th>형태</th><th>완성형</th><th>만드는 법</th><th>주요 용도</th></tr></thead><tbody>{guide.rows.map((item) => <tr key={`${item.form}-${item.completed}`}><td data-label="형태">{item.form}</td><td data-label="완성형" lang="ja">{item.completed}</td><td data-label="만드는 법">{item.formation}</td><td data-label="주요 용도">{item.use}</td></tr>)}</tbody></table></div>
    <p>{guide.note}</p>
  </section>;
}

function UsageGuideTable({ guide }: { guide: UsageGuide }) {
  return <div className="usage-guide-stack">
    <UsageGuideCore guide={guide} />
    {guide.memoryAid && <details className="usage-memory-aid"><summary><span><b>품사·그룹 기억법</b><small>기억이 나지 않을 때 펼쳐 보세요</small></span><em>{guide.memoryAid.badge}</em></summary><div><p>{guide.memoryAid.rule}</p><dl><div><dt>활용 핵심</dt><dd lang="ja">{guide.memoryAid.formation}</dd></div><div><dt>예시</dt><dd lang="ja">{guide.memoryAid.examples.join("　·　")}</dd></div><div className="memory-caution"><dt>주의</dt><dd>{guide.memoryAid.caution}</dd></div></dl></div></details>}
  </div>;
}

function KanjiCompositionPanel({ composition }: { composition: KanjiComposition }) {
  return <section className="kanji-composition" aria-label={`${composition.word} 한자 구성`}>
    <header>
      <div><span>핵심 단어 구성</span><h4 lang="ja">{composition.word}<small>{composition.reading ? `（${composition.reading}）` : ""}</small></h4></div>
      <p><b>{composition.meaning || "뜻 미등록"}</b>{composition.pronunciation && <small>한국어식 발음 {composition.pronunciation}</small>}</p>
    </header>
    {composition.readingGroups.length > 0 && <div className="kanji-group-readings">
      {composition.readingGroups.map((group) => <p key={`${group.word}-${group.reading}`}><span>통째 읽기</span><b lang="ja">{group.word} → {group.reading}</b><small>글자별 소리로 억지로 나누지 않습니다.</small></p>)}
    </div>}
    <div className="kanji-component-grid">
      {composition.characters.map((item, index) => <article key={`${item.character}-${index}`} className={item.isTarget ? "target" : "companion"}>
        <header><strong lang="ja">{item.character}</strong><div><span>{item.isTarget ? "이번 학습 한자" : "함께 쓰인 한자"}</span><b>{item.meaning}</b></div></header>
        <dl>
          <div className="word-reading"><dt>단어에서 읽기</dt><dd lang={item.readingInWord ? "ja" : "ko"}>{item.readingInWord || (item.readingGroup ? `${item.readingGroup} 전체` : "미분리")}</dd></div>
          <div><dt>음독</dt><dd lang="ja">{item.onyomi}</dd></div>
          <div><dt>훈독</dt><dd lang="ja">{item.kunyomi}</dd></div>
        </dl>
        {!item.available && <small className="kanji-missing">개별 한자 카드 미등록</small>}
      </article>)}
    </div>
    <p className="kanji-reading-note"><b>단어에서 읽기</b>는 이 단어 안에서 실제로 소리 나는 방식입니다. 음독·훈독은 각 한자의 대표 읽기입니다.</p>
  </section>;
}

function VocabularyRelationsPanel({ items }: { items: VocabularyRelation[] }) {
  const groups = [
    { type: "similar" as const, title: "유사어", description: "뜻이 가깝지만 쓰임과 뉘앙스가 다릅니다." },
    { type: "opposite" as const, title: "반대어", description: "뜻이 반대인 단어를 함께 묶어 기억합니다." },
  ].map((group) => ({ ...group, items: items.filter((item) => item.type === group.type) }))
    .filter((group) => group.items.length > 0);

  if (groups.length === 0) return null;
  return <section className="vocabulary-relations" aria-label="관련 어휘">
    <header><div><span>어휘 연결</span><h4>유사어·반대어</h4></div><p>단어를 혼자 외우지 않고 의미 관계로 연결합니다.</p></header>
    {groups.map((group) => <section className={`relation-group ${group.type}`} key={group.type}>
      <header><div><strong>{group.title}</strong><small>{group.description}</small></div><span>{group.items.length}개</span></header>
      <div className="relation-card-grid">
        {group.items.map((item) => <article className="relation-card" key={`${item.type}-${item.word}`}>
          <h5 lang="ja"><FuriganaText text={item.word} reading={item.reading} markup={item.ruby} /></h5>
          <dl>
            <div><dt>히라가나</dt><dd lang="ja">{item.reading || "미등록"}</dd></div>
            <div><dt>한국어식 발음</dt><dd>{item.pronunciation || "미등록"}</dd></div>
            <div><dt>뜻</dt><dd>{item.meaning || "미등록"}</dd></div>
          </dl>
          {item.note && <p className="relation-note"><b>뉘앙스 차이</b>{item.note}</p>}
        </article>)}
      </div>
    </section>)}
  </section>;
}

function LearningFields({ lines, explanation = false, usageGuide = null, kanjiComposition = null, vocabularyRelations = [] }: { lines: { label: string; value: string }[]; explanation?: boolean; usageGuide?: UsageGuide | null; kanjiComposition?: KanjiComposition | null; vocabularyRelations?: VocabularyRelation[] }) {
  const fields = fieldsFromLines(lines);
  const exampleLabels = new Set(["예문", "예문 요미가나", "예문 한글 발음", "예문 뜻"]);
  const hiddenLabels = new Set(["단어 요미가나"]);
  if (kanjiComposition) ["뜻", "음독", "훈독", "핵심 단어", "한국어식 발음", "단어 뜻"].forEach((label) => hiddenLabels.add(label));
  const hasStructuredExample = Boolean(fields["예문 요미가나"]);
  const headword = (fields["단어 요미가나"] || "").replace(/([一-龯々]+)\[[^\]]+\]/gu, "$1");
  const conjugatedForms = fields["기본 활용"]?.match(/[一-龯々ぁ-んァ-ヶー]+/gu) || [];
  const exampleHighlights = [...new Set([headword, ...conjugatedForms].filter(Boolean))];
  return <div className={`answer-sheet ${explanation ? "explanation-sheet" : ""}`}>{kanjiComposition && <KanjiCompositionPanel composition={kanjiComposition} />}{lines.map((line, index) => {
    if (hiddenLabels.has(line.label) || (usageGuide && ["기본 활용", "어미 변화"].includes(line.label)) || (hasStructuredExample && exampleLabels.has(line.label))) return null;
    const fieldClass = line.label === "예문" ? "example-field" : ["기본 활용", "어미 변화"].includes(line.label) ? "conjugation-field" : "";
    return <div key={`${line.label}-${index}`} className={fieldClass}><span>{line.label || "설명"}</span><p lang={/[ぁ-んァ-ヶ一-龯]/.test(line.value) ? "ja" : "ko"}>{line.value}</p></div>;
  })}{vocabularyRelations.length > 0 && <div className="vocabulary-relations-field"><VocabularyRelationsPanel items={vocabularyRelations} /></div>}{usageGuide && <div className="usage-guide-field"><UsageGuideTable guide={usageGuide} /></div>}{hasStructuredExample && <div className="vocabulary-example-field"><GrammarExample title="사용 예문" ruby={fields["예문 요미가나"]} korean={fields["예문 한글 발음"] || ""} meaning={fields["예문 뜻"] || ""} highlights={exampleHighlights} /></div>}</div>;
}

function explainGrammarTerms(value = "") {
  return value
    .replaceAll("動詞の普通形／丁寧形", "동사의 보통형 / 정중형")
    .replaceAll("形容詞の接続", "형용사 연결")
    .replaceAll("使役受身形", "사역수동형")
    .replaceAll("使役形", "사역형")
    .replaceAll("受身形", "수동형")
    .replaceAll("可能形", "가능형")
    .replaceAll("い形容詞", "‘い’로 끝나는 형용사")
    .replaceAll("な形容詞", "명사를 꾸밀 때 ‘な’를 붙이는 형용사")
    .replaceAll("普通形", "보통형")
    .replaceAll("丁寧形", "정중형")
    .replaceAll("辞書形", "사전형")
    .replaceAll("連体修飾", "명사 수식")
    .replaceAll("目的語", "목적어")
    .replaceAll("目的地", "목적지")
    .replaceAll("手段", "수단")
    .replaceAll("起点", "시작점")
    .replaceAll("終点", "끝점")
    .replaceAll("話題", "화제")
    .replaceAll("焦点", "초점")
    .replaceAll("動詞", "동사")
    .replaceAll("名詞", "명사")
    .replaceAll("場所", "장소")
    .replaceAll("人＋", "사람＋")
    .replaceAll("い형용사", "‘い’로 끝나는 형용사")
    .replaceAll("な형용사", "명사를 꾸밀 때 ‘な’를 붙이는 형용사")
    .replaceAll("＋", " + ")
    .replaceAll("／", " / ")
    .replaceAll("・", "·");
}

type HighlightRange = { start: number; end: number };
type FuriganaPart = { text: string; base?: string; reading?: string; start: number; end: number };

function surfaceFromRuby(value = "") {
  return value.replace(/([一-龯々]+)\[[^\]]+\]/gu, "$1");
}

function findHighlightRange(value: string, highlights: string[]): HighlightRange | null {
  const surface = surfaceFromRuby(value);
  const candidates = [...new Set(highlights.filter(Boolean))].sort((left, right) => right.length - left.length);
  for (const candidate of candidates) {
    const start = surface.indexOf(candidate);
    if (start >= 0) return { start, end: start + candidate.length };
  }
  return null;
}

type PronunciationUnit = { surface: string; reading: string; korean: string; offset: number };

function pronunciationUnits(value: string, previousWasRuby = false): PronunciationUnit[] {
  const units: Array<{ surface: string; offset: number }> = [];
  let offset = 0;
  for (const character of value) {
    const normalized = toHiragana(character);
    if (units.length && /[ゃゅょぁぃぅぇぉゎっんー]/u.test(normalized)) units[units.length - 1].surface += character;
    else units.push({ surface: character, offset });
    offset += character.length;
  }
  return units.map((unit, index) => {
    const previousSurface = units[index - 1]?.surface || "";
    const particleContext = index === 0 ? previousWasRuby : /[ァ-ヶー]$/u.test(previousSurface);
    const reading = unit.surface === "は" && particleContext
      ? "わ"
      : unit.surface === "へ" && particleContext ? "え" : toHiragana(unit.surface);
    return {
      ...unit,
      reading,
      korean: /[ぁ-んァ-ヶー]/u.test(unit.surface) ? kanaToHangul(reading) : "",
    };
  });
}

function InteractiveFurigana({ value, highlights = [], showKorean = false }: { value: string; highlights?: string[]; showKorean?: boolean }) {
  return <InteractiveFuriganaSession key={`${value}\u0000${highlights.join("\u0000")}`} value={value} highlights={highlights} showKorean={showKorean} />;
}

function InteractiveFuriganaSession({ value, highlights, showKorean }: { value: string; highlights: string[]; showKorean: boolean }) {
  const [visibleWords, setVisibleWords] = useState<Set<number>>(() => new Set());
  const parts: FuriganaPart[] = [];
  const pattern = /([一-龯々]+)\[([^\]]+)\]/gu;
  let cursor = 0;
  let surfaceCursor = 0;
  let match;
  while ((match = pattern.exec(value)) !== null) {
    if (match.index > cursor) {
      const text = value.slice(cursor, match.index);
      parts.push({ text, start: surfaceCursor, end: surfaceCursor + text.length });
      surfaceCursor += text.length;
    }
    parts.push({ text: "", base: match[1], reading: match[2], start: surfaceCursor, end: surfaceCursor + match[1].length });
    surfaceCursor += match[1].length;
    cursor = pattern.lastIndex;
  }
  if (cursor < value.length) {
    const text = value.slice(cursor);
    parts.push({ text, start: surfaceCursor, end: surfaceCursor + text.length });
  }
  const highlightRange = findHighlightRange(value, highlights);
  function toggleWord(index: number) {
    setVisibleWords((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }
  return <>{parts.map((part, index) => {
    const highlighted = Boolean(highlightRange && part.start < highlightRange.end && part.end > highlightRange.start);
    if (!part.base) {
      if (showKorean) return <span className="pronunciation-run" key={`text-${index}`}>{pronunciationUnits(part.text, Boolean(parts[index - 1]?.base)).map((unit) => {
        const unitStart = part.start + unit.offset;
        const unitEnd = unitStart + unit.surface.length;
        const unitHighlighted = Boolean(highlightRange && unitStart < highlightRange.end && unitEnd > highlightRange.start);
        return <span className={`pronunciation-unit ${unitHighlighted ? "current-word" : ""}`} key={`${unit.offset}-${unit.surface}`}><span className="pronunciation-base">{unit.surface}</span>{unit.korean && <span className="pronunciation-korean" aria-hidden="true">{unit.korean}</span>}</span>;
      })}</span>;
      if (!highlighted || !highlightRange) return <span key={`text-${index}`}>{part.text}</span>;
      const localStart = Math.max(0, highlightRange.start - part.start);
      const localEnd = Math.min(part.text.length, highlightRange.end - part.start);
      return <span key={`text-${index}`}>{part.text.slice(0, localStart)}<mark className="current-word">{part.text.slice(localStart, localEnd)}</mark>{part.text.slice(localEnd)}</span>;
    }
    const visible = visibleWords.has(index);
    return <button key={`${part.base}-${index}`} type="button" className={`furigana-word ${visible ? "visible" : ""} ${highlighted ? "current-word" : ""}`} onClick={() => toggleWord(index)} aria-pressed={visible} aria-label={`${part.base} 요미가나 ${visible ? "숨기기" : "보기"}`}><span className="furigana-stack"><span className="furigana-base">{part.base}</span>{visible && <span className="furigana-reading" aria-hidden="true">{part.reading}</span>}{showKorean && <span className="pronunciation-korean" aria-hidden="true">{kanaToHangul(part.reading || "")}</span>}</span></button>;
  })}</>;
}

function RubyMarkup({ value }: { value: string }) {
  const parts: Array<{ text: string; base?: string; reading?: string }> = [];
  const pattern = /([一-龯々]+)\[([^\]]+)\]/gu;
  let cursor = 0;
  let match;
  while ((match = pattern.exec(value)) !== null) {
    if (match.index > cursor) parts.push({ text: value.slice(cursor, match.index) });
    parts.push({ text: "", base: match[1], reading: match[2] });
    cursor = pattern.lastIndex;
  }
  if (cursor < value.length) parts.push({ text: value.slice(cursor) });
  return <>{parts.map((part, index) => part.base
    ? <ruby key={`${part.base}-${index}`}>{part.base}<rt>{part.reading}</rt></ruby>
    : <span key={`text-${index}`}>{part.text}</span>)}</>;
}

function splitFurigana(text: string, reading: string) {
  if (!text || !reading || !/[一-龯々]/u.test(text)) return null;
  const textCharacters = [...text];
  const readingCharacters = [...reading];
  const isKana = (value: string) => /[ぁ-んァ-ヶー]/u.test(value);
  let prefixLength = 0;
  while (
    prefixLength < textCharacters.length && prefixLength < readingCharacters.length &&
    textCharacters[prefixLength] === readingCharacters[prefixLength] && isKana(textCharacters[prefixLength])
  ) prefixLength++;

  let suffixLength = 0;
  while (
    suffixLength < textCharacters.length - prefixLength && suffixLength < readingCharacters.length - prefixLength
  ) {
    const textCharacter = textCharacters[textCharacters.length - 1 - suffixLength];
    const readingCharacter = readingCharacters[readingCharacters.length - 1 - suffixLength];
    if (textCharacter !== readingCharacter || !isKana(textCharacter)) break;
    suffixLength++;
  }

  const textEnd = suffixLength ? textCharacters.length - suffixLength : textCharacters.length;
  const readingEnd = suffixLength ? readingCharacters.length - suffixLength : readingCharacters.length;
  const base = textCharacters.slice(prefixLength, textEnd).join("");
  const ruby = readingCharacters.slice(prefixLength, readingEnd).join("");
  if (!base || !ruby || !/[一-龯々]/u.test(base)) return null;
  return {
    prefix: textCharacters.slice(0, prefixLength).join(""),
    base,
    ruby,
    suffix: textCharacters.slice(textEnd).join(""),
  };
}

function FuriganaText({ text, reading, markup = "" }: { text: string; reading: string; markup?: string }) {
  if (markup.includes("[")) return <RubyMarkup value={markup} />;
  const parts = splitFurigana(text, reading);
  if (!parts) return <>{text}</>;
  return <>{parts.prefix}<ruby aria-label={`${text}（${reading}）`}>{parts.base}<rt>{parts.ruby}</rt></ruby>{parts.suffix}</>;
}

function teachingHeadword(card: Card, lines: { label: string; value: string }[]) {
  const fields = fieldsFromLines(lines);
  if (card.deck === "vocabulary") return { text: card.front, reading: fields["히라가나 읽기"] || "", markup: fields["단어 요미가나"] || "" };
  if (card.deck === "kanji") {
    const core = String(fields["핵심 단어"] || "").match(/^(.+?)[（(]([^）)]+)[）)]$/u);
    if (core) return { text: core[1].trim(), reading: core[2].trim(), markup: fields["단어 요미가나"] || "" };
  }
  if (card.deck === "grammar") return { text: fields["문형"] || card.front, reading: "", markup: "" };
  return { text: card.front, reading: "", markup: "" };
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  if (BROWSER_STORAGE_MODE) {
    const { browserApi } = await import("./browser-api");
    return browserApi<T>(path, init);
  }
  const response = await fetch(`${API}${path}`, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || "요청을 처리하지 못했습니다.");
  return value;
}

export default function Home() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const [studyOpen, setStudyOpen] = useState(false);
  const [activeView, setActiveView] = useState<"today" | "foundation" | "practical" | "progress" | "errors">("today");
  const [activeCurriculumDay, setActiveCurriculumDay] = useState<number | null>(null);
  const [answer, setAnswer] = useState<Card | null>(null);
  const [input, setInput] = useState("");
  const [selectedOption, setSelectedOption] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<string[]>([]);
  const [teachStep, setTeachStep] = useState<"content" | "connect">("content");
  const [memoryConnected, setMemoryConnected] = useState(false);
  const [practiceRun, setPracticeRun] = useState(0);
  const [hintUsed, setHintUsed] = useState(false);
  const [retryUsed, setRetryUsed] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [busy, setBusy] = useState(false);
  const timerRef = useRef({ startedAt: 0, pausedAt: 0, pausedTotal: 0, firstActionMs: null as number | null });

  const load = async (curriculumDay: number | null = activeCurriculumDay) => {
    try {
      setError("");
      const value = await api<Overview>(`/api/overview${curriculumDay ? `?curriculumDay=${curriculumDay}` : ""}`);
      setData(value);
      setActiveCurriculumDay(value.course.activeDay || null);
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : "연결할 수 없습니다."); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    let active = true;
    api<Overview>("/api/overview")
      .then((value) => {
        if (!active) return;
        setData(value);
        setActiveCurriculumDay(value.course.activeDay || value.course.day || null);
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "연결할 수 없습니다."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const current = data?.nextAction?.card || null;
  const progressPercent = Math.round((data?.course.progress || 0) * 100);
  const answerLines = useMemo(() => parseBack(answer?.back || current?.back || ""), [answer, current]);
  const isCorrect = Boolean(answer?.assessment?.correct);

  function activeElapsedMs() {
    if (!timerRef.current.startedAt) return 0;
    const now = performance.now();
    const end = timerRef.current.pausedAt || now;
    return Math.max(0, end - timerRef.current.startedAt - timerRef.current.pausedTotal);
  }

  function startQuestionTimer() {
    timerRef.current = { startedAt: performance.now(), pausedAt: 0, pausedTotal: 0, firstActionMs: null };
    setElapsedMs(0);
  }

  function updateStudyOpen(open: boolean) {
    setStudyOpen(open);
    try {
      if (open) window.sessionStorage.setItem(STUDY_SESSION_KEY, "1");
      else window.sessionStorage.removeItem(STUDY_SESSION_KEY);
    } catch {
      // The modal still works when session storage is unavailable.
    }
  }

  function continueStudyWith(nextOverview: Overview) {
    setData(nextOverview);
    setActiveCurriculumDay(nextOverview.course.activeDay || null);
    setAnswer(null);
    setInput("");
    setSelectedOption("");
    setSelectedOrder([]);
    setTeachStep("content");
    setMemoryConnected(false);
    setHintUsed(false);
    setRetryUsed(false);
    updateStudyOpen(true);
    if (nextOverview.nextAction?.kind === "test") startQuestionTimer();
    else {
      timerRef.current = { startedAt: 0, pausedAt: 0, pausedTotal: 0, firstActionMs: null };
      setElapsedMs(0);
    }
  }

  function markFirstAction() {
    if (timerRef.current.firstActionMs === null) timerRef.current.firstActionMs = activeElapsedMs();
  }

  function openStudy() {
    setActiveView("today");
    if (!data?.nextAction) return;
    updateStudyOpen(true);
    if (data?.nextAction?.kind === "test") startQuestionTimer();
  }

  function closeStudy() {
    updateStudyOpen(false);
    setAnswer(null);
    setInput("");
    setSelectedOption("");
    setSelectedOrder([]);
    setTeachStep("content");
    setMemoryConnected(false);
    setHintUsed(false);
    setRetryUsed(false);
  }

  async function startAdvance() {
    if (!data?.course.advanceAvailable) return;
    try {
      setBusy(true);
      setError("");
      const day = data.course.day;
      const next = await api<Overview>(`/api/overview?curriculumDay=${day}`);
      setData(next);
      setActiveCurriculumDay(next.course.activeDay || day);
      setActiveView("today");
      if (next.nextAction) {
        updateStudyOpen(true);
        if (next.nextAction.kind === "test") startQuestionTimer();
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "선행 학습을 시작하지 못했습니다."); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    const handleVisibility = () => {
      if (!timerRef.current.startedAt) return;
      if (document.hidden && !timerRef.current.pausedAt) timerRef.current.pausedAt = performance.now();
      if (!document.hidden && timerRef.current.pausedAt) {
        timerRef.current.pausedTotal += performance.now() - timerRef.current.pausedAt;
        timerRef.current.pausedAt = 0;
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  useEffect(() => {
    if (!data || studyOpen) return;
    try {
      if (window.sessionStorage.getItem(STUDY_SESSION_KEY) !== "1") return;
      const restore = window.setTimeout(() => {
        setStudyOpen(true);
        if (data.nextAction?.kind === "test") startQuestionTimer();
      }, 0);
      return () => window.clearTimeout(restore);
    } catch {
      // Session restoration is an optional safeguard.
    }
  }, [data, studyOpen]);

  useEffect(() => {
    if (!studyOpen || data?.nextAction?.kind !== "test" || answer) return;
    const interval = window.setInterval(() => setElapsedMs(activeElapsedMs()), 250);
    return () => window.clearInterval(interval);
  }, [answer, data?.nextAction?.kind, studyOpen]);

  async function reveal(gaveUp = false) {
    if (!current) return;
    if (!gaveUp && current.prompt?.kind === "input" && !input.trim()) {
      setError("문제에서 요구한 형식으로 답을 먼저 입력해 주세요.");
      return;
    }
    if (!gaveUp && current.prompt?.kind === "choice" && !selectedOption) {
      setError("선지를 하나 선택해 주세요.");
      return;
    }
    if (!gaveUp && current.prompt?.kind === "order" && selectedOrder.length !== current.prompt.options.length) {
      setError("모든 문장 조각을 순서대로 선택해 주세요.");
      return;
    }
    try {
      setBusy(true);
      setError("");
      const measuredElapsed = activeElapsedMs();
      const orderResponse = selectedOrder.map((id) => current.prompt?.options.find((option) => option.id === id)?.text || "").join("");
      const checked = await api<{ card: Card; assessment: Assessment; retryRequired?: boolean }>("/api/check", {
        method: "POST",
        body: JSON.stringify({
          id: current.id,
          facet: current.firstTestFacet || undefined,
          memorySkill: current.memorySkill || undefined,
          response: current.prompt?.kind === "order" ? orderResponse : input,
          selectedOptionId: selectedOption,
          elapsedMs: measuredElapsed,
          firstActionMs: timerRef.current.firstActionMs ?? measuredElapsed,
          hintUsed,
          gaveUp,
          retryUsed,
        }),
      });
      setElapsedMs(measuredElapsed);
      if (checked.retryRequired) {
        setRetryUsed(true);
        setInput("");
        setSelectedOption("");
        setSelectedOrder([]);
        setError(checked.assessment.reason);
        return;
      }
      setError("");
      setAnswer({ ...checked.card, assessment: checked.assessment });
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : "정답을 불러오지 못했습니다."); }
    finally { setBusy(false); }
  }

  function showHint() {
    markFirstAction();
    setHintUsed(true);
  }

  async function teach() {
    if (!current || !data) return;
    try {
      setBusy(true);
      const result = await api<{ overview: Overview }>("/api/teach", { method: "POST", body: JSON.stringify({ id: current.id, date: data.date, curriculumDay: activeCurriculumDay }) });
      continueStudyWith(result.overview);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "교습 저장에 실패했습니다."); }
    finally { setBusy(false); }
  }

  async function rate(ratingOverride?: string) {
    if (!current || !data || !answer?.assessment) return;
    try {
      setBusy(true);
      const rating = ratingOverride || answer.assessment.rating;
      const errorType = current.prompt?.errorType || "recall";
      const result = await api<{ overview: Overview }>("/api/rate", { method: "POST", body: JSON.stringify({
        id: current.id, rating, date: data.date, errorType,
        skill: current.prompt?.mode || "recall", facet: current.firstTestFacet || undefined,
        memorySkill: current.memorySkill || undefined, curriculumDay: activeCurriculumDay,
        hintUsed, retryUsed, matchType: answer.assessment.matchType,
      }) });
      let nextOverview = result.overview;
      if (rating === "again") {
        const relearned = await api<{ overview: Overview }>("/api/relearn", { method: "POST", body: JSON.stringify({ id: current.id, date: data.date, errorType, facet: current.firstTestFacet || undefined, memorySkill: current.memorySkill || undefined, curriculumDay: activeCurriculumDay }) });
        nextOverview = relearned.overview;
      }
      const day = activeCurriculumDay || nextOverview.course.activeDay;
      const refreshedOverview = await api<Overview>(`/api/overview${day ? `?curriculumDay=${day}` : ""}`);
      continueStudyWith(refreshedOverview);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "평가 저장에 실패했습니다."); }
    finally { setBusy(false); }
  }

  if (loading) return <main className="loading-screen"><span className="loading-mark">日</span><p>오늘의 학습을 준비하고 있습니다.</p></main>;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">日</span><div><strong>JP N3 EDU</strong><small>100 DAYS · FIRST PASS</small></div></div>
        <nav aria-label="주요 메뉴">
          <button className={`nav-item ${activeView === "today" ? "active" : ""}`} onClick={() => setActiveView("today")}><span>오늘</span><small>今日</small></button>
          <button className="nav-item" onClick={openStudy}><span>학습</span><small>学習</small></button>
          <button className={`nav-item ${activeView === "foundation" ? "active" : ""}`} onClick={() => setActiveView("foundation")}><span>기초</span><small>基礎</small></button>
          <button className={`nav-item ${activeView === "practical" ? "active" : ""}`} onClick={() => setActiveView("practical")}><span>실용</span><small>実用</small></button>
          <button className={`nav-item ${activeView === "progress" ? "active" : ""}`} onClick={() => setActiveView("progress")}><span>진도</span><small>進度</small></button>
          <button className={`nav-item ${activeView === "errors" ? "active" : ""}`} onClick={() => setActiveView("errors")}><span>오답</span><small>復習</small></button>
        </nav>
        <div className="sidebar-note"><span>{BROWSER_STORAGE_MODE ? "LOCAL" : "DB"}</span><p>revision {data?.database.metadata.db_revision || "-"}</p><small>{BROWSER_STORAGE_MODE ? "브라우저 자동 저장" : "로컬 저장 정상"}</small></div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div><p className="eyebrow">月曜日 · DAY {data?.course.day || 1}</p><h1>{data?.profile.name || "연구원"}님, 오늘도 한 걸음.</h1></div>
          <button className="profile-button" onClick={() => setProfileOpen(true)}><span>{(data?.profile.name || "연").slice(0, 1)}</span><div>{data?.profile.name}<small>{data?.profile.goal}</small></div></button>
        </header>

        {error && <div className="error-banner"><strong>연결 확인</strong><span>{error}</span><button onClick={() => void load()}>다시 시도</button></div>}

        {activeView === "today" && <>
        <section className="hero-grid">
          <article className="focus-card">
            <div className="focus-copy"><p className="eyebrow light">TODAY&apos;S FOCUS</p><h2>1회독의 속도를<br/>기억의 밀도로.</h2><p>{data?.nextAction ? data.today.adaptive.reason : data?.today.pendingFacetCards ? `교습 완료 · 분산 첫 테스트 ${data.today.pendingFacetCards}개가 진행 중입니다.` : `${data?.course.completed || 0}일차 정규 학습을 완료했습니다.`}</p>{data?.nextAction ? <button className="primary-button" onClick={openStudy}>{data.nextAction.kind === "test" ? "복습·테스트 이어하기" : `${data.course.activeDay ? `${data.course.activeDay}일차 ` : ""}새 카드 교습 시작`} <span>→</span></button> : data?.course.advanceAvailable ? <button className="primary-button advance-button" onClick={() => void startAdvance()} disabled={busy}>{data.course.day}일차 미리 학습 <span>→</span></button> : data?.today.pendingFacetCards ? <button className="primary-button" disabled>교습 완료 · 첫 테스트 진행 중</button> : <button className="primary-button" disabled>오늘 정규 학습 완료</button>}</div>
            <div className="day-seal"><strong>{data?.course.day || 1}</strong><span>/ 100일</span><small>{data?.course.week || 1}주차</small></div>
          </article>

          <article className="progress-card">
            <div className="section-heading"><div><p className="eyebrow">COURSE</p><h3>전체 진도</h3></div><strong>{progressPercent}%</strong></div>
            <div className="progress-track"><span style={{ width: `${Math.max(progressPercent, 2)}%` }} /></div>
            <div className="progress-meta"><span><b>{data?.course.completed || 0}</b> 완료</span><span><b>{(data?.course.total || 100) - (data?.course.completed || 0)}</b> 남음</span></div>
            <div className="checkpoint"><span>최근 저장점</span><p>{data?.database.checkpoint?.label || "첫 수업 준비 완료"}</p></div>
          </article>
        </section>

        <section className="today-section">
          <div className="section-heading"><div><p className="eyebrow">TODAY&apos;S PLAN</p><h3>오늘의 학습 현황</h3><p className="section-description">엄격한 첫 테스트 완료 수 / 오늘 총 학습량</p></div><span className="date-chip">{data?.date}</span></div>
          <div className="metric-grid">
            <Metric icon="語" label="단어" progress={data?.today.learningProgress.byDeck.vocabulary} unit="개" tone="coral" />
            <Metric icon="漢" label="한자" progress={data?.today.learningProgress.byDeck.kanji} unit="자" tone="teal" />
            <Metric icon="文" label="문법" progress={data?.today.learningProgress.byDeck.grammar} unit="개" tone="gold" />
            <Metric icon="復" label="첫 테스트" progress={data?.today.learningProgress.firstTests} unit="장" tone="ink" />
          </div>
          {data?.today.learningProgress.vocabularyFacets && <VocabularyFacetProgress progress={data.today.learningProgress.vocabularyFacets} />}
        </section>

        <section className="queue-grid">
          <article className="queue-card">
            <div className="section-heading"><div><p className="eyebrow">NEXT</p><h3>다음 학습</h3></div><span className="status-dot">준비됨</span></div>
            {current ? <div className="next-preview"><span>{deckName[current.deck] || current.deck}</span><strong lang="ja">{current.front}</strong><small>{data?.nextAction?.kind === "test" ? `${current.prompt?.label || "엄격 테스트"} · ${current.prompt?.expectedFormat || "지정 형식"}` : "교습 내용 보기 → 기억 연결 → 분산 첫 테스트 대기"}</small></div> : data?.today.pendingFacetCards ? <div className="completion-state"><b>교습 완료 · 첫 테스트 진행 중</b><span>다른 단어 처리량을 채운 읽기·뜻·표기 시험부터 다시 나타납니다.</span></div> : <div className="completion-state"><b>{data?.course.completed || 0}일차 학습 완료</b><span>카드 기록과 전체 진도, 최근 저장점이 함께 저장되었습니다.</span>{data?.course.advanceAvailable && <button type="button" onClick={() => void startAdvance()} disabled={busy}>선택 · {data.course.day}일차 미리 학습하기</button>}</div>}
          </article>
          <article className="queue-card compact">
            <div className="section-heading"><div><p className="eyebrow">MEMORY</p><h3>기억 상태</h3></div></div>
            <div className="memory-list"><span>학습 중 <b>{data?.database.states.learning || 0}</b></span><span>복습 단계 <b>{data?.database.states.review || 0}</b></span><span>재학습 <b>{data?.database.states.relearning || 0}</b></span></div>
          </article>
        </section>

        {data?.database.grammar && <GrammarProgress grammar={data.database.grammar} />}
        </>}

        {activeView === "progress" && data && <ProgressReport report={data.database.reports.progress} mastery={data.database.reports.mastery} trust={data.database.reports.contentTrust} checkpoint={data.database.checkpoint} onBack={() => setActiveView("today")} />}
        {activeView === "errors" && data && <ErrorReport report={data.database.reports.errors} onStudy={openStudy} hasStudy={Boolean(data.nextAction)} onBack={() => setActiveView("today")} />}
        {activeView === "foundation" && data && <FoundationLab key={data.profile.id} profile={data.profile} onBack={() => setActiveView("today")} />}
        {activeView === "practical" && data && <PracticalLab key={data.profile.id} profile={data.profile} onBack={() => setActiveView("today")} />}
      </main>

      {studyOpen && <StudyPanel data={data} current={current} answer={answer} answerLines={answerLines} input={input} onInput={(value) => { if (value && !input) markFirstAction(); setInput(value); }} onFirstAction={markFirstAction} selectedOption={selectedOption} onSelect={(value) => { markFirstAction(); setSelectedOption(value); }} selectedOrder={selectedOrder} onOrderChange={(value) => { markFirstAction(); setSelectedOrder(value); }} teachStep={teachStep} memoryConnected={memoryConnected} practiceRun={practiceRun} onStartMemory={() => { setPracticeRun((run) => run + 1); setMemoryConnected(false); setTeachStep("connect"); }} onBackToContent={() => { setTeachStep("content"); setMemoryConnected(false); }} onMemoryComplete={() => setMemoryConnected(true)} hintUsed={hintUsed} elapsedMs={elapsedMs} isCorrect={isCorrect} busy={busy} onClose={closeStudy} onReveal={() => void reveal(false)} onHint={showHint} onGiveUp={() => void reveal(true)} onTeach={teach} onSaveRating={() => void rate()} onOverrideRating={(rating) => void rate(rating)} />}
      {profileOpen && data && <ProfileDialog profile={data.profile} onClose={() => setProfileOpen(false)} onChanged={(overview) => { setData(overview); setActiveCurriculumDay(overview.course.activeDay || null); }} />}
    </div>
  );
}

function Metric({ icon, label, progress, unit, tone }: { icon: string; label: string; progress?: LessonProgress; unit: string; tone: string }) {
  const completed = progress?.completed || 0;
  const total = progress?.total || 0;
  const remaining = Math.max(0, total - completed);
  const complete = Boolean(progress?.complete);
  const percent = total ? Math.min(100, Math.round((completed / total) * 100)) : 0;
  return <article className={`metric-card ${tone} ${complete ? "complete" : completed ? "in-progress" : "not-started"}`}>
    <div className="metric-card-top"><span className="metric-icon">{complete ? "✓" : icon}</span><span className="metric-state">{complete ? "학습 완료" : completed ? "학습 중" : "시작 전"}</span></div>
    <div className="metric-content"><p>{label}</p><strong>{completed}<small> / {total}{unit}</small></strong></div>
    <div className="metric-progress" role="progressbar" aria-label={`${label} 학습 진도`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={completed}><span style={{ width: `${percent}%` }} /></div>
    <small className="metric-caption">{complete ? "오늘 목표를 모두 마쳤습니다" : `${remaining}${unit} 남음 · ${percent}% 완료`}</small>
  </article>;
}

function VocabularyFacetProgress({ progress }: { progress: Overview["today"]["learningProgress"]["vocabularyFacets"] }) {
  const labels = { reading: "히라가나 읽기", meaning: "한국어 뜻", form: "일본어 표기" } as const;
  return <section className="facet-progress-panel" aria-label="단어 3축 첫 테스트 진행">
    <header><div><span>SPACED FIRST TEST</span><h3>단어 첫 테스트는 세 방향으로 분산됩니다</h3></div><b>통합 완료 {progress.integrated.passed} / {progress.integrated.total}</b></header>
    <div>{(["reading", "meaning", "form"] as const).map((facet) => {
      const value = progress.byFacet[facet];
      const percent = value.total ? Math.round((value.passed / value.total) * 100) : 0;
      return <article key={facet}><span>{labels[facet]}</span><strong>{value.passed}<small> / {value.total}</small></strong><div role="progressbar" aria-label={`${labels[facet]} 진행`} aria-valuemin={0} aria-valuemax={value.total} aria-valuenow={value.passed}><i style={{ width: `${percent}%` }} /></div></article>;
    })}</div>
    <p>같은 단어의 읽기·뜻·표기는 연속 출제하지 않고, 서로 다른 단어 처리량을 채운 뒤 섞어서 제시합니다.</p>
  </section>;
}

function BackButton({ label, onClick, className = "" }: { label: string; onClick: () => void; className?: string }) {
  return <button type="button" className={`back-button ${className}`.trim()} onClick={onClick}><span aria-hidden="true">←</span>{label}</button>;
}

function FoundationLab({ profile, onBack }: { profile: Profile; onBack: () => void }) {
  const [manager, setManager] = useState<FoundationManager | null>(null);
  const [moduleId, setModuleId] = useState("");
  const [setId, setSetId] = useState("");
  const [questions, setQuestions] = useState<FoundationQuestion[]>([]);
  const [testMode, setTestMode] = useState<"full" | "weak">("full");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [responses, setResponses] = useState<Array<{ itemId: string; response: string; elapsedMs: number }>>([]);
  const [testInput, setTestInput] = useState("");
  const [result, setResult] = useState<FoundationResult | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const questionStartedAt = useRef(0);

  useEffect(() => {
    let active = true;
    api<{ foundation: FoundationManager }>("/api/foundation")
      .then((value) => { if (active) setManager(value.foundation); })
      .catch((reason) => { if (active) setMessage(reason instanceof Error ? reason.message : "기초 암기 기록을 불러오지 못했습니다."); });
    return () => { active = false; };
  }, []);

  const selectedModule = manager?.modules.find((module) => module.id === moduleId) || null;
  const selectedSet = selectedModule?.sets.find((set) => set.id === setId) || null;
  const currentQuestion = questions[questionIndex] || null;

  function selectModule(nextModule: FoundationModule) {
    setModuleId(nextModule.id);
    setSetId(nextModule.sets[0]?.id || "");
    setMessage("");
    window.requestAnimationFrame(() => document.querySelector(".foundation-scope")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function startTest(mode: "full" | "weak") {
    if (!selectedModule || !selectedSet) return;
    try {
      setBusy(true);
      setMessage("");
      const value = await api<{ questions: FoundationQuestion[]; mode: "full" | "weak" }>(
        `/api/foundation/questions?module=${encodeURIComponent(selectedModule.id)}&set=${encodeURIComponent(selectedSet.id)}&mode=${mode}`,
      );
      setQuestions(value.questions);
      setTestMode(value.mode);
      setQuestionIndex(0);
      setResponses([]);
      setTestInput("");
      setResult(null);
      questionStartedAt.current = performance.now();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "셀프테스트를 시작하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function recordAnswer(response: string) {
    if (!currentQuestion || busy) return;
    if (!response.trim() && response !== "") return;
    const nextResponses = [...responses, {
      itemId: currentQuestion.id,
      response,
      elapsedMs: Math.round(Math.max(0, performance.now() - questionStartedAt.current)),
    }];
    if (questionIndex + 1 < questions.length) {
      setResponses(nextResponses);
      setQuestionIndex((index) => index + 1);
      setTestInput("");
      questionStartedAt.current = performance.now();
      return;
    }
    try {
      setBusy(true);
      const value = await api<{ result: FoundationResult; foundation: FoundationManager }>("/api/foundation", {
        method: "POST",
        body: JSON.stringify({ moduleId, setId, mode: testMode, responses: nextResponses }),
      });
      setResult(value.result);
      setManager(value.foundation);
      setQuestions([]);
      setResponses([]);
      setTestInput("");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "셀프테스트 결과를 저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  function closeTest() {
    setQuestions([]);
    setResponses([]);
    setResult(null);
    setTestInput("");
    setMessage("");
  }

  const groupedReference = selectedSet ? Object.entries(selectedSet.reference.reduce<Record<string, FoundationReference[]>>((groups, item) => {
    const group = selectedModule?.id === "numbers" && selectedSet.id === "basic"
      ? Number(item.label.replaceAll(",", "")) <= 10 ? "0~10 기본 수" : "20~100 단위 수"
      : item.group;
    (groups[group] ||= []).push(item);
    return groups;
  }, {})) : [];
  const weakDetails = result?.details.filter((detail) => !detail.correct) || [];

  return <section className="foundation-page">
    <BackButton label="오늘 화면으로" onClick={onBack} className="view-back-button" />
    <header className="foundation-heading">
      <div><p className="eyebrow">FOUNDATION MEMORY LAB</p><h2>기초 암기실험실</h2><p>필요할 때 골라 점검하는 선택 학습입니다. 100일 진도와 정규 SRS에는 영향을 주지 않습니다.</p></div>
      <span><b>{profile.name}</b> 프로필에만 기록</span>
    </header>
    {message && <div className="foundation-message">{message}</div>}

    <div className="foundation-modules">
      {manager?.modules.map((module) => {
        const latest = module.sets.map((set) => set.latest).filter(Boolean).sort((a, b) => Number(b?.id || 0) - Number(a?.id || 0))[0];
        return <button type="button" key={module.id} className={module.id === moduleId ? "active" : ""} onClick={() => selectModule(module)}>
          <span className="foundation-icon" lang="ja">{module.icon}</span>
          <span><small>{module.japanese}</small><b>{module.title}</b><em>{module.description}</em></span>
          <strong>{latest ? `${latest.accuracy}%` : "미점검"}</strong>
        </button>;
      }) || <p>암기 모듈을 준비하고 있습니다.</p>}
    </div>

    {selectedModule && selectedSet && <section className="foundation-scope">
      <header><div><p className="eyebrow">SELECTED MODULE</p><h3>{selectedModule.title}</h3><p>{selectedModule.description}</p></div><span>{selectedModule.attempts}회 점검</span></header>
      <div className="foundation-set-tabs" role="tablist" aria-label={`${selectedModule.title} 범위`}>
        {selectedModule.sets.map((set) => <button type="button" role="tab" aria-selected={set.id === setId} className={set.id === setId ? "active" : ""} key={set.id} onClick={() => setSetId(set.id)}>
          <b>{set.title}</b><small>{set.total}항목</small>
        </button>)}
      </div>

      <article className="foundation-reference">
        <header><div><span>암기표 · 먼저 보고 익히기</span><h3>{selectedSet.title}</h3><p>{selectedSet.description}</p></div>
          <div className="foundation-latest">
            <span>최근 {selectedSet.latest ? `${selectedSet.latest.accuracy}%` : "미점검"}</span>
            <small>최고 {selectedSet.bestAccuracy === null ? "-" : `${selectedSet.bestAccuracy}%`} · 약점 {selectedSet.latest?.weakCount || 0}개</small>
          </div>
        </header>
        <div className={`foundation-reference-groups foundation-${selectedModule.id}`}>
          {groupedReference.map(([group, items]) => <section className="foundation-reference-group" key={group}><h4><span>{group}</span><em>{items.length}개</em></h4><div className="foundation-reference-items">{items.map((item) => <div className="foundation-reference-item" key={item.id}><b lang="ja">{item.value}</b><small>{item.label}</small></div>)}</div></section>)}
        </div>
        <footer>
          <p>암기표를 충분히 본 다음 시험을 시작하세요. 시험 중에는 정답을 보여주지 않고 마지막에 약점표를 만듭니다.</p>
          <div><button type="button" className="foundation-secondary" disabled={busy || !selectedSet.latest?.weakCount} onClick={() => void startTest("weak")}>약점 {selectedSet.latest?.weakCount || 0}개만 다시</button><button type="button" className="foundation-primary" disabled={busy} onClick={() => void startTest("full")}>전체 셀프테스트 시작 <span>→</span></button></div>
        </footer>
      </article>
    </section>}

    {(currentQuestion || result) && <div className="foundation-test-overlay" role="dialog" aria-modal="true" aria-label="기초 암기 셀프테스트">
      <section className="foundation-test-panel">
        <button type="button" className="close-button" aria-label="셀프테스트 닫기" onClick={closeTest}>×</button>
        {currentQuestion && <>
          <header><p className="eyebrow">SELF TEST · {testMode === "weak" ? "WEAK ONLY" : "FULL"}</p><h2>{selectedSet?.title}</h2><div className="foundation-test-progress"><span style={{ width: `${((questionIndex + 1) / questions.length) * 100}%` }} /></div><small>{questionIndex + 1} / {questions.length}</small></header>
          <form onSubmit={(event) => { event.preventDefault(); if (testInput.trim()) void recordAnswer(testInput); }}>
            <span>{currentQuestion.group}</span>
            <strong>{currentQuestion.cue}</strong>
            <p>{currentQuestion.cueNote}</p>
            <label>정답 입력<input autoFocus lang="ja" value={testInput} onChange={(event) => setTestInput(event.target.value)} placeholder="일본어 키패드로 입력" /></label>
            <div><button type="button" className="foundation-give-up" disabled={busy} onClick={() => void recordAnswer("")}>모름</button><button type="submit" className="foundation-primary" disabled={busy || !testInput.trim()}>{busy ? "저장 중" : "답 확정"}</button></div>
          </form>
        </>}
        {result && <section className="foundation-result">
          <header><p className="eyebrow">RESULT SAVED</p><h2>{result.accuracy}%</h2><p>{result.correct} / {result.total} 정답 · {weakDetails.length ? `약점 ${weakDetails.length}개를 찾았습니다.` : "이번 범위를 모두 기억했습니다."}</p></header>
          <div className="foundation-result-summary"><span>프로필별 저장 완료</span><b>{result.mode === "weak" ? "약점 재시험" : "전체 셀프테스트"}</b><small>{result.completedAt}</small></div>
          {weakDetails.length ? <div className="foundation-weak-table"><div><b>문항</b><b>내 답</b><b>정답</b></div>{weakDetails.map((detail) => <div key={detail.itemId}><span>{detail.cue}</span><span lang="ja">{detail.response || "모름"}</span><strong lang="ja">{detail.correctAnswer}</strong></div>)}</div> : <div className="foundation-perfect">✓ 약점 항목이 없습니다.</div>}
          <footer><button type="button" className="foundation-secondary" onClick={closeTest}>결과 닫기</button>{weakDetails.length > 0 && <button type="button" className="foundation-primary" onClick={() => void startTest("weak")}>약점만 다시 시험</button>}</footer>
        </section>}
      </section>
    </div>}
  </section>;
}

function ProgressReport({ report, mastery, trust, checkpoint, onBack }: { report: Overview["database"]["reports"]["progress"]; mastery: Overview["database"]["reports"]["mastery"]; trust: Overview["database"]["reports"]["contentTrust"]; checkpoint: Overview["database"]["checkpoint"]; onBack: () => void }) {
  return <section className="report-page">
    <BackButton label="오늘 화면으로" onClick={onBack} className="view-back-button" />
    <header className="report-heading"><div><p className="eyebrow">PROGRESS REPORT</p><h2>학습 진도 리포트</h2><p>교재 등록량이 아니라 첫 테스트까지 끝낸 일차를 기준으로 집계합니다.</p></div><strong>{Math.round((report.completed / Math.max(1, report.total)) * 100)}%</strong></header>
    <div className="report-metrics">
      <article><span>완료</span><b>{report.completed}<small> / {report.total}일</small></b></article>
      <article><span>다음 진도</span><b>DAY {report.nextDay}</b></article>
      <article><span>검수 교재 준비</span><b>DAY {report.readyThrough}<small>까지</small></b></article>
      <article><span>누적 평가 정확도</span><b>{report.accuracy === null ? "미측정" : `${report.accuracy}%`}<small>{report.attempts}회</small></b></article>
    </div>
    <article className="report-card checkpoint-report"><span>최근 자동 저장점</span><b>{checkpoint?.label || "저장 기록 없음"}</b><small>{checkpoint?.saved_at || "-"}</small></article>
    <article className="report-card"><div className="report-card-title"><div><span>일차별 진행</span><h3>첫 테스트 완료 현황</h3></div><small>DAY 1~90 문법 2개 · DAY 91~100 누적 복습</small></div>
      <div className="day-report-list">{report.days.map((day) => {
        const tested = day.tested.vocabulary + day.tested.kanji + day.tested.grammar;
        const expected = day.expected.vocabulary + day.expected.kanji + day.expected.grammar;
        return <div key={day.day} className={day.complete ? "complete" : tested ? "active" : "ready"}><b>DAY {day.day}</b><span>단어 {day.tested.vocabulary}/{day.expected.vocabulary}</span><span>한자 {day.tested.kanji}/{day.expected.kanji}</span><span>{day.expected.grammar ? `문법 ${day.tested.grammar}/${day.expected.grammar}` : "문법 누적복습"}</span><strong>{day.complete ? "완료" : tested ? `${tested}/${expected}` : "대기"}</strong></div>;
      })}</div>
    </article>
    <MasteryAndTrust mastery={mastery} trust={trust} />
  </section>;
}

function MasteryAndTrust({ mastery, trust }: { mastery: Overview["database"]["reports"]["mastery"]; trust: Overview["database"]["reports"]["contentTrust"] }) {
  return <>
    <article className="report-card mastery-report"><div className="report-card-title"><div><span>MEMORY MASTERY</span><h3>장기 기억 정착도</h3></div><small>첫 정답이 아니라 복습 간격을 기준으로 계산합니다.</small></div>
      <div className="mastery-stages"><div><span>미학습</span><b>{mastery.unseen}</b></div><div><span>학습 중</span><b>{mastery.learning}</b></div><div><span>정착 시작</span><b>{mastery.settling}</b><small>7일 미만</small></div><div><span>기억 정착</span><b>{mastery.established}</b><small>7일 이상</small></div><div className="mastered"><span>장기 기억</span><b>{mastery.mastered}</b><small>30일 이상</small></div></div>
      <div className="mastery-decks">{Object.entries(mastery.byDeck).map(([deck, value]) => <div key={deck}><b>{deckName[deck] || deck}</b><span>첫 테스트 {value.tested} / {value.total}</span><span>정착 {value.established}</span><span>장기 기억 {value.mastered}</span></div>)}</div>
    </article>
    <article className="report-card trust-report"><div className="report-card-title"><div><span>CONTENT TRUST</span><h3>콘텐츠 검수 상태</h3></div><b className={trust.auditStatus === "검수 통과" ? "trust-ok" : "trust-warn"}>{trust.auditStatus}</b></div>
      <div className="trust-grid"><div><span>검수 표시 카드</span><b>{trust.reviewed} / {trust.total}</b></div><div><span>검수 커버리지</span><b>{trust.reviewCoverage}%</b></div><div><span>추가 용법 검토</span><b>{trust.usageNeedsReview}개</b></div><div><span>최근 데이터 점검</span><b>{trust.lastAudit || "기록 없음"}</b></div></div>
    </article>
    <TextAssessmentPanel />
  </>;
}

function PracticalLab({ profile, onBack }: { profile: Profile; onBack: () => void }) {
  const [manager, setManager] = useState<PracticalManager | null>(null);
  const [tab, setTab] = useState<"library" | "exam">("library");
  const [category, setCategory] = useState<"all" | PracticalExpression["category"]>("all");
  const [difficulty, setDifficulty] = useState<"all" | PracticalExpression["difficulty"]>("all");
  const [query, setQuery] = useState("");
  const [selectedExpressionId, setSelectedExpressionId] = useState("");
  const [selectedExamId, setSelectedExamId] = useState("");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | number>>({});
  const [result, setResult] = useState<PracticalResult | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api<{ practical: PracticalManager }>("/api/practical")
      .then((value) => {
        if (!active) return;
        setManager(value.practical);
      })
      .catch((reason) => { if (active) setMessage(reason instanceof Error ? reason.message : "실용 표현을 불러오지 못했습니다."); });
    return () => { active = false; };
  }, []);

  const expressions = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase();
    return (manager?.expressions || []).filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (difficulty !== "all" && item.difficulty !== difficulty) return false;
      if (!keyword) return true;
      return [item.expression, item.reading, item.meaning, item.example, item.register]
        .some((value) => value.toLocaleLowerCase().includes(keyword));
    });
  }, [category, difficulty, manager, query]);

  const selectedExpression = manager?.expressions.find((item) => item.id === selectedExpressionId) || null;
  const selectedExam = manager?.exams.find((item) => item.id === selectedExamId) || null;
  const currentQuestion = selectedExam?.questions[questionIndex] || null;
  const currentResponse = currentQuestion ? answers[currentQuestion.id] : undefined;
  const responseReady = currentResponse !== undefined && String(currentResponse).trim() !== "";
  const levels: PracticalExpression["difficulty"][] = ["low", "medium", "high"];

  async function markLearned() {
    if (!selectedExpression) return;
    setBusy(true); setMessage("");
    try {
      const value = await api<{ practical: PracticalManager }>("/api/practical/learn", {
        method: "POST",
        body: JSON.stringify({ expressionId: selectedExpression.id }),
      });
      setManager(value.practical);
      setMessage(`${selectedExpression.expression} 학습 확인을 ${profile.name} 프로필에 저장했습니다.`);
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "학습 확인을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }

  function openExam(examId: string) {
    setSelectedExamId(examId);
    setQuestionIndex(0);
    setAnswers({});
    setResult(null);
    setMessage("");
    window.requestAnimationFrame(() => document.querySelector(".practical-exam-stage")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function submitExam() {
    if (!selectedExam) return;
    if (selectedExam.questions.some((item) => answers[item.id] === undefined || String(answers[item.id]).trim() === "")) {
      setMessage("모든 문항에 답한 뒤 제출해 주세요.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      const value = await api<{ result: PracticalResult; practical: PracticalManager }>("/api/practical/exams", {
        method: "POST",
        body: JSON.stringify({ examId: selectedExam.id, answers }),
      });
      setResult(value.result);
      setManager(value.practical);
      window.requestAnimationFrame(() => document.querySelector(".practical-result")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "시험 결과를 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }

  function nextQuestion() {
    if (!selectedExam || !currentQuestion || !responseReady) {
      setMessage("답을 선택하거나 입력해 주세요.");
      return;
    }
    setMessage("");
    if (questionIndex < selectedExam.questions.length - 1) {
      setQuestionIndex((index) => index + 1);
      return;
    }
    void submitExam();
  }

  function closeExam() {
    setSelectedExamId("");
    setQuestionIndex(0);
    setAnswers({});
    setResult(null);
    setMessage("");
  }

  return <section className="practical-page">
    <BackButton label="오늘 화면으로" onClick={onBack} className="view-back-button" />
    <header className="practical-heading">
      <div><p className="eyebrow">REAL JAPANESE · CONTEXT LAB</p><h2>실용 표현과 문맥 시험</h2><p>일본에서 자주 쓰는 복합동사·연어·관용구·상황 표현을 예문으로 익히고, 문맥 길이에 따라 단계적으로 시험합니다.</p></div>
      <span><b>{manager?.summary.total || 36}</b>개 검수 표현</span>
    </header>

    {message && <div className="practical-message" role="status">{message}</div>}

    <div className="practical-summary">
      <article><span>학습 확인</span><b>{manager?.summary.learned || 0}<small> / {manager?.summary.total || 36}</small></b></article>
      <article><span>시험 경험</span><b>{manager?.summary.tested || 0}<small>개 표현</small></b></article>
      <article><span>최근 정답</span><b>{manager?.summary.remembered || 0}<small>개 표현</small></b></article>
      <article className={manager?.summary.weak ? "has-weak" : ""}><span>다시 볼 표현</span><b>{manager?.summary.weak || 0}<small>개</small></b></article>
    </div>

    <div className="practical-mode-tabs" role="tablist" aria-label="실용 표현 학습 방식">
      <button type="button" className={tab === "library" ? "active" : ""} onClick={() => { setTab("library"); closeExam(); }}><span>01</span><b>표현 모음집</b><small>뜻·결합·예문 학습</small></button>
      <button type="button" className={tab === "exam" ? "active" : ""} onClick={() => { setTab("exam"); setSelectedExpressionId(""); }}><span>02</span><b>문맥형 시험</b><small>하·중·상 단계 평가</small></button>
    </div>

    {tab === "library" && <div className="practical-library">
      <div className="practical-library-tools">
        <div className="practical-filter-group" role="group" aria-label="표현 종류">
          <button type="button" className={category === "all" ? "active" : ""} onClick={() => setCategory("all")}>전체</button>
          {manager && Object.entries(manager.categories).map(([key, label]) => <button type="button" key={key} className={category === key ? "active" : ""} onClick={() => setCategory(key as PracticalExpression["category"])}>{label}</button>)}
        </div>
        <div className="practical-level-filter" role="group" aria-label="표현 난이도">
          <button type="button" className={difficulty === "all" ? "active" : ""} onClick={() => setDifficulty("all")}>전체 난이도</button>
          {levels.map((level) => <button type="button" key={level} className={difficulty === level ? "active" : ""} onClick={() => setDifficulty(level)}>난이도 {manager?.difficulties[level].label}</button>)}
        </div>
        <label className="practical-search"><span>표현 검색</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="일본어·읽기·한국어 뜻" /></label>
      </div>

      <div className="practical-library-layout">
        <div className="practical-expression-list">
          {expressions.map((item) => <button type="button" key={item.id} className={`${selectedExpressionId === item.id ? "active" : ""} ${item.progress?.learnedAt ? "learned" : ""}`} onClick={() => { setSelectedExpressionId(item.id); setMessage(""); }}>
            <span>{manager?.categories[item.category]} · 난이도 {manager?.difficulties[item.difficulty].label}</span>
            <b lang="ja">{item.expression}</b>
            <small>{item.meaning}</small>
            {item.progress?.learnedAt && <em>✓ 학습 확인</em>}
          </button>)}
          {!expressions.length && <div className="empty-state">조건에 맞는 표현이 없습니다.</div>}
        </div>

        <article className={`practical-expression-detail ${selectedExpression ? "selected" : ""}`}>
          {selectedExpression ? <>
            <header><div><span>{manager?.categories[selectedExpression.category]} · 난이도 {manager?.difficulties[selectedExpression.difficulty].label}</span><h3 lang="ja"><RubyMarkup value={selectedExpression.ruby} /></h3><p lang="ja">{selectedExpression.reading}</p></div><strong>{selectedExpression.register}</strong></header>
            <div className="practical-meaning"><span>핵심 뜻</span><b>{selectedExpression.meaning}</b></div>
            <dl><div><dt>결합 방식</dt><dd lang="ja">{selectedExpression.pattern}</dd></div><div><dt>사용 감각</dt><dd>{selectedExpression.note}</dd></div></dl>
            <section className="practical-example"><span>자연스러운 사용 예문</span><p lang="ja"><InteractiveFurigana value={selectedExpression.exampleRuby} highlights={[selectedExpression.expression.replace(/^～|～$/gu, "")]} /></p><small>한자를 누르면 해당 읽기만 표시됩니다.</small><b>{selectedExpression.exampleMeaning}</b></section>
            <footer><span>{selectedExpression.progress?.testAttempts ? `시험 ${selectedExpression.progress.testAttempts}회 · ${selectedExpression.progress.correctCount}회 정답` : "아직 이 표현의 시험 기록이 없습니다."}</span><button type="button" disabled={busy} onClick={() => void markLearned()}>{selectedExpression.progress?.learnedAt ? "다시 학습 확인" : "이 표현 학습 확인"} <b>→</b></button></footer>
          </> : <div className="practical-detail-placeholder"><span lang="ja">句</span><b>표현을 선택해 주세요.</b><p>뜻과 결합 방식, 사용 감각, 클릭형 요미가나 예문이 여기에 표시됩니다.</p></div>}
        </article>
      </div>
    </div>}

    {tab === "exam" && !selectedExam && <div className="practical-exam-catalog">
      <header><div><p className="eyebrow">ADAPTIVE CONTEXT</p><h3>난이도는 문맥의 길이와 추론량으로 구분합니다.</h3></div><span>권장 시작 <b>난이도 {manager?.difficulties[manager.summary.recommendedDifficulty].label || "하"}</b></span></header>
      <div className="practical-difficulty-grid">
        {levels.map((level, levelIndex) => {
          const meta = manager?.difficulties[level];
          const scoped = manager?.exams.filter((item) => item.difficulty === level) || [];
          return <section key={level} className={`difficulty-${level} ${manager?.summary.recommendedDifficulty === level ? "recommended" : ""}`}>
            <header><span>{String(levelIndex + 1).padStart(2, "0")}</span><div><small>난이도 {meta?.label}</small><h4>{meta?.title}</h4><p>{meta?.description}</p></div>{manager?.summary.recommendedDifficulty === level && <em>현재 권장</em>}</header>
            <div>{scoped.map((item) => <button type="button" key={item.id} onClick={() => openExam(item.id)}><span>SET {item.set} · {item.questions.length}문항</span><b>{item.title}</b><small>{item.latest ? `최근 ${item.latest.score}/${item.latest.total} · ${item.latest.accuracy}%` : item.guide}</small><em>{item.attemptCount ? `${item.attemptCount}회 응시` : "응시 가능"} →</em></button>)}</div>
            <footer>{meta?.contextGuide}</footer>
          </section>;
        })}
      </div>
      <p className="practical-exam-note">각 시험은 정답을 중간에 공개하지 않습니다. 마지막 제출 뒤 정답·이유·대상 표현의 추가 예문을 함께 복습합니다. 70% 이상이면 다음 난이도를 권장합니다.</p>
    </div>}

    {tab === "exam" && selectedExam && <section className="practical-exam-stage">
      <BackButton label="시험 목록으로" onClick={closeExam} className="view-back-button" />
      {!result ? <>
        <header className="practical-exam-header">
          <div><span>난이도 {manager?.difficulties[selectedExam.difficulty].label} · SET {selectedExam.set}</span><h3>{selectedExam.title}</h3><p>{selectedExam.guide}</p></div>
          <strong>{questionIndex + 1}<small> / {selectedExam.questions.length}</small></strong>
        </header>
        <div className="practical-test-progress"><span style={{ width: `${((questionIndex + 1) / selectedExam.questions.length) * 100}%` }} /></div>
        {selectedExam.passage && <article className="practical-passage"><span>공통 독해 문단</span><p lang="ja">{selectedExam.passage}</p></article>}
        {currentQuestion && <article className="practical-question-card">
          <header><span>{currentQuestion.kind === "choice" ? "4지선다 · 문맥 판단" : "직접 입력 · 표현 산출"}</span><h4>{currentQuestion.prompt}</h4></header>
          {currentQuestion.context && <p className="practical-question-context" lang="ja">{currentQuestion.context}</p>}
          {currentQuestion.kind === "choice" && <div className="practical-options">{(currentQuestion.options || []).map((option, optionIndex) => <button type="button" key={option} className={currentResponse === optionIndex ? "selected" : ""} onClick={() => setAnswers({ ...answers, [currentQuestion.id]: optionIndex })}><span>{optionIndex + 1}</span><b lang="ja">{option}</b></button>)}</div>}
          {currentQuestion.kind === "input" && <label className="practical-input"><span>일본어로 답하기</span><input lang="ja" autoComplete="off" value={String(currentResponse ?? "")} onChange={(event) => setAnswers({ ...answers, [currentQuestion.id]: event.target.value })} placeholder="문맥에 맞는 일본어 표현 입력" /></label>}
          <footer><button type="button" className="foundation-secondary" disabled={questionIndex === 0 || busy} onClick={() => { setQuestionIndex((index) => Math.max(0, index - 1)); setMessage(""); }}>← 이전 문항</button><button type="button" className="foundation-primary" disabled={!responseReady || busy} onClick={nextQuestion}>{busy ? "결과 저장 중" : questionIndex === selectedExam.questions.length - 1 ? "시험 제출" : "답 확정 · 다음"} <span>→</span></button></footer>
        </article>}
      </> : <article className="practical-result">
        <header><span>{result.passed ? "PASS · 다음 단계 권장" : "REVIEW · 같은 단계 복습 권장"}</span><strong>{result.accuracy}<small>점</small></strong><h3>{result.score} / {result.total}문항 정답</h3><p>{profile.name} 프로필에 표현별 정오답과 시험 기록을 저장했습니다.</p></header>
        <div className="practical-result-details">{result.details.map((detail, index) => <section key={detail.id} className={detail.correct ? "correct" : "incorrect"}>
          <header><span>{index + 1}</span><div><small>{detail.correct ? "정답" : "오답"}</small><h4 lang="ja"><RubyMarkup value={detail.expression.ruby} /></h4><p>{detail.expression.meaning}</p></div></header>
          <dl><div><dt>내 답</dt><dd lang="ja">{detail.response === "" ? "미응답" : detail.correctOption !== null ? (selectedExam.questions[index].options?.[Number(detail.response)] || detail.response) : detail.response}</dd></div><div><dt>정답</dt><dd lang="ja">{detail.correctAnswer}</dd></div></dl>
          <p>{detail.explanation}</p>
          <div className="practical-result-example"><span>복습 예문</span><b lang="ja"><RubyMarkup value={detail.expression.exampleRuby} /></b><small>{detail.expression.exampleMeaning}</small></div>
        </section>)}</div>
        <footer><button type="button" className="foundation-secondary" onClick={closeExam}>시험 목록으로</button><button type="button" className="foundation-primary" onClick={() => { setAnswers({}); setQuestionIndex(0); setResult(null); setMessage(""); }}>같은 세트 다시 풀기</button></footer>
      </article>}
    </section>}
  </section>;
}

function TextAssessmentPanel() {
  const [manager, setManager] = useState<AssessmentManager | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<AssessmentResult | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ assessments: AssessmentManager }>("/api/assessments")
      .then((value) => setManager(value.assessments))
      .catch((reason) => setMessage(reason instanceof Error ? reason.message : "평가 목록을 불러오지 못했습니다."));
  }, []);

  const selected = manager?.items.find((item) => item.id === selectedId) || null;
  async function submit() {
    if (!selected || selected.questions.some((question) => answers[question.id] === undefined)) { setMessage("모든 문항의 답을 선택해 주세요."); return; }
    setBusy(true); setMessage("");
    try {
      const value = await api<{ result: AssessmentResult; assessments: AssessmentManager }>("/api/assessments", { method: "POST", body: JSON.stringify({ assessmentId: selected.id, answers }) });
      setResult(value.result); setManager(value.assessments);
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "평가 저장에 실패했습니다."); }
    finally { setBusy(false); }
  }

  return <article className="report-card assessment-report"><div className="report-card-title"><div><span>TEXT N3 ASSESSMENT</span><h3>텍스트형 N3 실전 평가</h3></div><small>듣기·말하기 없이 독해와 언어지식을 점검합니다.</small></div>
    {message && <p className="assessment-message">{message}</p>}
    {!selected && <div className="assessment-list">{manager?.items.map((item) => <button type="button" key={item.id} disabled={item.locked} onClick={() => { setSelectedId(item.id); setAnswers({}); setResult(null); setMessage(""); }}><span>{item.requiredDay ? `DAY ${item.requiredDay}` : "기초 진단"}</span><b>{item.title}</b><small>{item.locked ? `현재 DAY ${manager.completedDay} · 아직 잠김` : item.latest ? `최근 ${item.latest.score}/${item.latest.total}점` : `${item.timeGuide} · 응시 가능`}</small></button>) || <div className="empty-state">평가 목록을 불러오는 중입니다.</div>}</div>}
    {selected && <div className="assessment-sheet"><button type="button" className="back-button" onClick={() => { setSelectedId(""); setResult(null); }}>← 평가 목록</button><header><span>{selected.requiredDay ? `DAY ${selected.requiredDay}` : "BASELINE"}</span><h4>{selected.title}</h4><small>{selected.timeGuide}</small></header><p className="assessment-passage" lang="ja">{selected.passage}</p>
      <div className="assessment-questions">{selected.questions.map((question, questionIndex) => { const detail = result?.details.find((item) => item.id === question.id); return <fieldset key={question.id} disabled={Boolean(result)}><legend>{questionIndex + 1}. {question.prompt}</legend><div>{question.options.map((option, optionIndex) => <label key={option}><input type="radio" name={question.id} checked={answers[question.id] === optionIndex} onChange={() => setAnswers({ ...answers, [question.id]: optionIndex })} /><span>{option}</span>{detail && optionIndex === detail.correctOption && <em>정답</em>}</label>)}</div>{detail && <p className={detail.correct ? "correct" : "incorrect"}>{detail.correct ? "정답" : "오답"} · {detail.explanation}</p>}</fieldset>; })}</div>
      {result ? <div className="assessment-score"><strong>{result.score} / {result.total}</strong><span>{Math.round((result.score / result.total) * 100)}점 · 결과를 프로필에 저장했습니다.</span></div> : <button type="button" className="primary-button wide" disabled={busy} onClick={() => void submit()}>평가 제출</button>}
    </div>}
  </article>;
}

function ErrorReport({ report, onStudy, hasStudy, onBack }: { report: Overview["database"]["reports"]["errors"]; onStudy: () => void; hasStudy: boolean; onBack: () => void }) {
  const topError = Object.entries(report.byType).sort((a, b) => b[1] - a[1])[0];
  return <section className="report-page">
    <BackButton label="오늘 화면으로" onClick={onBack} className="view-back-button" />
    <header className="report-heading"><div><p className="eyebrow">ERROR REPORT</p><h2>오답·재학습 리포트</h2><p>틀린 카드는 사라지지 않고 오류 유형과 다음 복습일을 함께 관리합니다.</p></div><strong>{report.unresolved}<small>개 복습 중</small></strong></header>
    <div className="report-metrics error-metrics"><article><span>누적 오답</span><b>{report.total}</b></article><article><span>복습 중</span><b>{report.unresolved}</b></article><article><span>해결 완료</span><b>{report.resolved}</b></article><article><span>가장 많은 유형</span><b>{topError ? errorTypeName[topError[0]] || topError[0] : "없음"}</b></article></div>
    <article className="report-card"><div className="report-card-title"><div><span>미해결 오답</span><h3>다음 복습 대기 목록</h3></div>{hasStudy && <button type="button" onClick={onStudy}>오늘 학습으로 이동</button>}</div>
      {report.items.length ? <div className="error-list">{report.items.map((item) => <div key={item.id}><span className="error-deck">{deckName[item.deck] || item.deck}</span><b lang="ja">{item.front}</b><span>{errorTypeName[item.error_type] || item.error_type}</span><small>{item.due} 복습 예정</small></div>)}</div> : <div className="empty-state">현재 미해결 오답이 없습니다.</div>}
    </article>
  </section>;
}

function GrammarProgress({ grammar }: { grammar: Overview["database"]["grammar"] }) {
  const skills = [
    ["grammar-form-input", "형태 회상"],
    ["grammar-choice", "의미·뉘앙스"],
    ["grammar-order", "문장 배열"],
    ["grammar-text-choice", "텍스트 흐름"],
    ["grammar-production", "채팅 적용"],
  ];
  const skillResults = skills.map(([key, label]) => {
    const stat = grammar.skillStats[key] || { attempts: 0, correct: 0 };
    return { key, label, ...stat, accuracy: stat.attempts ? Math.round((stat.correct / stat.attempts) * 100) : null };
  });
  const assessedSkills = skillResults.filter((skill) => skill.attempts > 0);
  const totalAttempts = skillResults.reduce((sum, skill) => sum + skill.attempts, 0);
  const totalCorrect = skillResults.reduce((sum, skill) => sum + skill.correct, 0);
  const totalAccuracy = totalAttempts ? Math.round((totalCorrect / totalAttempts) * 100) : null;
  const evaluationHeadline = assessedSkills.length === 1
    ? `${assessedSkills[0].label} ${assessedSkills[0].attempts}회 · 정답률 ${assessedSkills[0].accuracy}%`
    : totalAttempts
      ? `전체 ${totalAttempts}회 · 종합 정답률 ${totalAccuracy}%`
      : "아직 평가 기록이 없습니다";
  const loadedPercent = Math.min(100, Math.round((grammar.loaded / Math.max(1, grammar.target)) * 100));
  const learnedPercent = Math.min(100, Math.round((grammar.learned / Math.max(1, grammar.target)) * 100));
  return <section className="grammar-progress-card">
    <div className="section-heading"><div><p className="eyebrow">GRAMMAR STATUS</p><h3>문법 콘텐츠·학습·평가 현황</h3></div></div>
    <div className="grammar-status-grid">
      <article className="grammar-status-panel content-readiness">
        <div className="grammar-status-heading"><span>콘텐츠 준비도</span><strong>{grammar.loaded}<small> / {grammar.target}</small></strong></div>
        <p>검수되어 앱에서 학습할 수 있는 문형 수입니다. <b>학습 성취가 아닙니다.</b></p>
        <div className="grammar-status-track"><span style={{ width: `${loadedPercent}%` }} /></div>
        <small>전체 교재의 {loadedPercent}% 준비</small>
      </article>
      <article className="grammar-status-panel learning-progress">
        <div className="grammar-status-heading"><span>실제 학습 진도</span><strong>{grammar.learned}<small> / {grammar.target}</small></strong></div>
        <p>교습을 시작해 학습 상태가 생성된 문형 수입니다.</p>
        <div className="grammar-status-track"><span style={{ width: `${learnedPercent}%` }} /></div>
        <small>전체 목표의 {learnedPercent}% 학습 시작</small>
      </article>
    </div>
    <div className="grammar-evaluation-summary">
      <div><span>평가 기록</span><strong>{evaluationHeadline}</strong></div>
      <small>정답을 제출한 테스트만 집계합니다.</small>
    </div>
    <div className="grammar-skill-grid">
      {skillResults.map((skill) => <div key={skill.key} className={skill.attempts ? "measured" : "unmeasured"}><span>{skill.label}</span><b>{skill.accuracy === null ? "미측정" : `${skill.accuracy}%`}</b><small>{skill.attempts}회 평가</small></div>)}
    </div>
    <p className="grammar-progress-note">정답 이후에도 형태·의미·배열·글 흐름·실제 문장 적용의 다섯 방식으로 순환 복습합니다.</p>
  </section>;
}

function StudyPanel({
  data, current, answer, answerLines, input, onInput, onFirstAction, selectedOption, onSelect,
  selectedOrder, onOrderChange,
  teachStep, memoryConnected, practiceRun, onStartMemory, onBackToContent, onMemoryComplete, hintUsed, elapsedMs, isCorrect, busy, onClose, onReveal,
  onHint, onGiveUp, onTeach, onSaveRating, onOverrideRating,
}: {
  data: Overview | null; current: Card | null; answer: Card | null; answerLines: { label: string; value: string }[];
  input: string; onInput: (value: string) => void; onFirstAction: () => void; selectedOption: string; onSelect: (value: string) => void;
  selectedOrder: string[]; onOrderChange: (value: string[]) => void;
  teachStep: "content" | "connect";
  memoryConnected: boolean; practiceRun: number; onStartMemory: () => void; onBackToContent: () => void; onMemoryComplete: () => void;
  hintUsed: boolean; elapsedMs: number; isCorrect: boolean; busy: boolean; onClose: () => void;
  onReveal: () => void; onHint: () => void; onGiveUp: () => void; onTeach: () => void;
  onSaveRating: () => void; onOverrideRating: (rating: string) => void;
}) {
  const isTest = data?.nextAction?.kind === "test";
  const isComplete = !current;
  const prompt = current?.prompt;
  const testAnswer = answer?.test;
  const assessment = answer?.assessment;
  const selectedText = prompt?.options.find((option) => option.id === selectedOption)?.text || "";
  const selectedOrderText = selectedOrder.map((id) => prompt?.options.find((option) => option.id === id)?.text || "").join("");
  const correctText = testAnswer?.kind === "choice"
    ? testAnswer.options.find((option) => option.id === testAnswer.correctOptionId)?.text || ""
    : testAnswer?.acceptedAnswers.join(" / ") || "";
  const seconds = (elapsedMs / 1000).toFixed(elapsedMs < 10_000 ? 1 : 0);
  const firstActionSeconds = ((assessment?.firstActionMs || 0) / 1000).toFixed(1);
  const typingSeconds = ((assessment?.typingMs || 0) / 1000).toFixed(1);
  const ratingEnglish = assessment?.rating ? assessment.rating.toUpperCase() : "";
  const memorySkillLabel = current?.memoryStatus?.skill === "reading" ? "읽기 기억"
    : current?.memoryStatus?.skill === "meaning" ? "뜻 기억"
      : current?.memoryStatus?.skill === "form" ? "표기 기억" : "종합 기억";
  const headword = current ? teachingHeadword(current, answerLines) : { text: "", reading: "", markup: "" };
  const grammarFields = fieldsFromLines(answerLines);
  const promptCue = prompt?.cue || current?.front || "";
  const promptCueLength = Array.from(promptCue.replace(/\s+/g, "")).length;
  const promptCueSize = promptCueLength >= 24 ? "prompt-cue-long" : promptCueLength >= 12 ? "prompt-cue-medium" : "";
  const teachingContent: ReactNode = current && (current.deck === "grammar"
    ? <GrammarLesson fields={grammarFields} front={current.front} />
    : <><h3 className="teaching-headword" lang="ja"><FuriganaText text={headword.text} reading={headword.reading} markup={headword.markup} /></h3><LearningFields lines={answerLines} usageGuide={current.usageGuide} kanjiComposition={current.kanjiComposition} vocabularyRelations={current.vocabularyRelations} /></>);

  return <div className="study-overlay" role="dialog" aria-modal="true" aria-label="학습 카드">
    <div key={`${current?.id || "empty"}:${isTest ? "test" : "teach"}`} className="study-panel">
      <header><div className="dialog-heading"><BackButton label={!isTest && teachStep === "connect" ? "교습 내용으로" : "대시보드로"} onClick={!isTest && teachStep === "connect" ? onBackToContent : onClose} className="dialog-back-button" /><p className="eyebrow">{isComplete ? "SESSION COMPLETE" : isTest ? "STRICT TEST · AUTO MEMORY" : `LEARNING · ${teachStep === "content" ? "1/2" : "2/2"}`}</p><h2>{isComplete ? "현재 학습 큐를 모두 마쳤습니다" : isTest ? prompt?.label || "형식이 정해진 테스트" : (teachStep === "content" ? "내용을 보고 먼저 공부하세요" : "4지선다로 세 번 기억을 연결하세요")}</h2></div><button type="button" className="close-button" onClick={onClose} aria-label="학습 닫기">×</button></header>
      {current ? <>
        <div className="study-progress"><span>{deckName[current.deck] || current.deck}</span><p>{isTest ? <><b className="timer-pill">{seconds}초</b> · {prompt?.kind === "input" ? "타이핑 시간 보정" : "활성 시간"} · {prompt?.expectedFormat || "지정 형식"}</> : "교습과 기억 연결은 채점하지 않음"}</p></div>
        {isTest && !answer && <details className="rating-policy"><summary>자동 기억 판정 기준</summary><p><b>Again</b> 오답·모름 · <b>Hard</b> 힌트 사용 또는 오타 수정 성공 · <b>Good</b> 무힌트 정답·객관식 정답 · <b>Easy</b> 서로 다른 날에 검증된 기억을 빠르게 자유 회상</p><small>응답시간은 회상 시작과 타이핑으로 나눠 기록하지만, 느리다는 이유만으로 정확한 답을 감점하지 않습니다. 객관식은 Easy가 되지 않습니다.</small></details>}
        {isTest && current.memoryStatus && <div className={`fsrs-status ${current.memoryStatus.provisional ? "provisional" : "stable"}`}>
          <div><span>FSRS · {memorySkillLabel}</span><b>{current.memoryStatus.bootstrap ? "기존 복습 기록을 안전하게 전환 중" : current.memoryStatus.provisional ? `날짜 분리 확인 ${current.memoryStatus.confirmedSuccesses} / 2` : "검증된 장기 기억"}</b></div>
          <div><span>다음 복습</span><b>{current.memoryStatus.dueDate}</b></div>
          {!current.memoryStatus.bootstrap && <div><span>현재 예상 회상</span><b>{current.memoryStatus.retrievability}%</b></div>}
        </div>}
        <article className={`flash-card ${isTest ? "test" : "teach"}`}>
            {isTest ? <>
              <span className="format-badge">답안 형식 · {prompt?.expectedFormat || "지정 형식"}</span>
              <p className="test-instruction">{prompt?.instruction}</p>
              {prompt?.goal && <div className="question-goal"><span>출제 조건</span><b>{prompt.goal}</b></div>}
              <span className="cue-label">{prompt?.cueLabel}</span>
              <h3 className={`prompt-cue ${promptCueSize}`.trim()} lang={/[ぁ-んァ-ヶ一-龯]/.test(promptCue) ? "ja" : "ko"}>{promptCue}</h3>

              {!answer && prompt?.kind === "choice" && <div className="choice-grid" role="radiogroup" aria-label={prompt.label}>
                {prompt.options.map((option, index) => <button key={option.id} type="button" role="radio" aria-checked={selectedOption === option.id} className={selectedOption === option.id ? "selected" : ""} onClick={() => onSelect(option.id)}><b>{index + 1}</b><span>{option.text}</span></button>)}
                <button type="button" className="submit-answer" onClick={onReveal} disabled={busy || !selectedOption}>선택한 답 제출</button>
              </div>}

              {!answer && prompt?.kind === "order" && <div className="order-builder">
                <div className="order-result" aria-live="polite">
                  {selectedOrder.length ? selectedOrder.map((id, index) => {
                    const option = prompt.options.find((item) => item.id === id);
                    return <button key={id} type="button" onClick={() => onOrderChange(selectedOrder.filter((selectedId) => selectedId !== id))} aria-label={`${option?.text || "조각"} 빼기`}><b>{index + 1}</b>{option?.text}</button>;
                  }) : <span>아래 조각을 순서대로 누르세요.</span>}
                </div>
                <div className="order-pieces">{prompt.options.map((option) => <button key={option.id} type="button" disabled={selectedOrder.includes(option.id)} onClick={() => onOrderChange([...selectedOrder, option.id])}>{option.text}</button>)}</div>
                <div className="order-actions"><button type="button" onClick={() => onOrderChange([])} disabled={!selectedOrder.length}>처음부터</button><button type="button" onClick={onReveal} disabled={busy || selectedOrder.length !== prompt.options.length}>완성 문장 제출</button></div>
              </div>}

              {!answer && prompt?.kind === "input" && <form className="answer-entry" onSubmit={(event) => { event.preventDefault(); onReveal(); }}><label htmlFor="answer">{prompt?.label || "내 답"}</label><input id="answer" value={input} onKeyDown={onFirstAction} onCompositionStart={onFirstAction} onChange={(event) => onInput(event.target.value)} placeholder={prompt?.placeholder || "답 입력"} autoFocus /><button type="submit" disabled={busy || !input.trim()}>답안 제출</button></form>}

              {!answer && <div className="recall-tools"><button type="button" onClick={onHint} disabled={busy || hintUsed}>{hintUsed ? "힌트 사용됨" : "힌트 보기"}</button><button type="button" onClick={onGiveUp} disabled={busy}>모름 · 정답 보기</button></div>}
              {!answer && hintUsed && <div className="hint-box"><b>힌트</b><span>{prompt?.hint}</span><small>정답이면 자동으로 Hard(힌트로 기억) 판정됩니다.</small></div>}

              {answer && <div className={`test-result ${assessment?.matchType === "partial" ? "partial" : isCorrect ? "correct" : "incorrect"}`}>
                <strong>{assessment?.matchType === "partial" ? "부분 정답입니다" : isCorrect ? "정답입니다" : "오답입니다"}</strong>
                <div><span>내 답</span><p>{prompt?.kind === "choice" ? selectedText || "모름" : prompt?.kind === "order" ? selectedOrderText || "모름" : input || "모름"}</p></div>
                <div><span>정답</span><p lang={/[ぁ-んァ-ヶ一-龯]/.test(correctText) ? "ja" : "ko"}>{correctText}</p></div>
              </div>}
              {answer && assessment?.feedback && <div className={`grading-feedback ${assessment.matchType}`}>
                <div><span>판정 근거</span><b>{assessment.feedback.label}</b><p>{assessment.feedback.basis}</p></div>
                {assessment.feedback.correction && <div><span>보완할 점</span><p>{assessment.feedback.correction}</p></div>}
              </div>}
              {answer && assessment && <div className={`memory-verdict ${assessment.rating}`}><span>자동 기억 판정 · {ratingEnglish}</span><strong>{assessment.memoryLabel}</strong><p>{assessment.reason}</p><small>회상 시작 {firstActionSeconds}초{prompt?.kind === "input" ? ` · 실제 입력 ${typingSeconds}초 · 정답 ${assessment.thresholds.inputLength}자 보정` : ""} · 제출 {seconds}초{assessment.hintUsed ? " · 힌트 사용" : ""}</small></div>}
              {answer && (current.deck === "grammar"
                ? <GrammarExplanation fields={grammarFields} />
                : <LearningFields lines={answerLines} explanation kanjiComposition={answer.kanjiComposition} vocabularyRelations={answer.vocabularyRelations} />)}
            </> : <>
              <span className="format-badge">{teachStep === "content" ? "교습 · 정답 전체 공개" : current.deck === "grammar" ? "문형 조립 · 무채점" : "기억 연결 · 무채점"}</span>
              <span className="card-kind">{teachStep === "content" ? "표기부터 예문까지 천천히 확인하세요" : current.deck === "grammar" ? "형태 완성·다른 예문 응용·문맥 적용을 차례로 연습하세요" : "각 문제에서 가장 알맞은 답 하나를 고르세요"}</span>
              {teachStep === "content" ? teachingContent
                : <MemoryConnection key={`${current.id}:${practiceRun}`} card={current} run={practiceRun} reviewContent={teachingContent} onComplete={onMemoryComplete} />}
            </>}
        </article>

        {!isTest && teachStep === "content" && <button type="button" className="primary-button wide" onClick={onStartMemory}>내용을 익혔어요 · 무채점 회상으로 <span>→</span></button>}
        {!isTest && teachStep === "connect" && <button type="button" className="primary-button wide" onClick={onTeach} disabled={busy || !memoryConnected}>{memoryConnected ? (current.deck === "vocabulary" ? "교습 완료 · 분산 테스트 대기열로" : "교습 완료 · 정답을 가리고 첫 테스트") : "세 가지 미니문제를 모두 선택하세요"} <span>→</span></button>}

        {isTest && answer && assessment && <button type="button" className={`rating-save ${assessment.rating}`} onClick={onSaveRating} disabled={busy}><b>{assessment.memoryLabel}으로 저장하고 다음</b><span>{ratingEnglish} 간격을 자동 적용합니다</span></button>}
        {isTest && answer && assessment && <details className="rating-adjust"><summary>자동 판정이 실제 기억과 다를 때만 수정</summary><div><button type="button" onClick={() => onOverrideRating("again")} disabled={busy}>Again</button><button type="button" onClick={() => onOverrideRating("hard")} disabled={busy}>Hard</button><button type="button" onClick={() => onOverrideRating("good")} disabled={busy}>Good</button><button type="button" onClick={() => onOverrideRating("easy")} disabled={busy}>Easy</button></div></details>}
      </> : <div className="study-completion"><span className="completion-mark">✓</span><b>저장과 검증이 완료되었습니다.</b><p>다음 학습 카드가 없습니다. 닫기를 누르면 갱신된 대시보드를 확인할 수 있습니다.</p><button type="button" className="primary-button" onClick={onClose}>대시보드 확인</button></div>}
    </div>
  </div>;
}

function MemoryConnection({ card, run, reviewContent, onComplete }: { card: Card; run: number; reviewContent: ReactNode; onComplete: () => void }) {
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showLesson, setShowLesson] = useState(false);
  const steps = useMemo(() => card.practice?.steps || [], [card.practice?.steps]);
  const optionSets = useMemo(() => Object.fromEntries(steps.map((step) => [step.id, arrangePracticeOptions(step, card.id, run)])), [card.id, run, steps]);
  const step = steps[currentIndex];

  function choose(step: LearningPracticeStep, optionId: string) {
    if (selected[step.id]) return;
    const next = { ...selected, [step.id]: optionId };
    setSelected(next);
    if (Object.keys(next).length === steps.length) onComplete();
  }

  const completed = Object.keys(selected).length;
  const selectedId = step ? selected[step.id] || "" : "";
  const answered = Boolean(selectedId);
  const isCorrect = Boolean(step && selectedId === step.correctOptionId);
  const correctText = step?.options.find((option) => option.id === step.correctOptionId)?.text || "";
  const visibleOptions = step ? optionSets[step.id] || step.options : [];
  const isGrammarPractice = card.deck === "grammar";
  return <div className="memory-recall" aria-label="테스트 전 무채점 4지선다">
    <div className="memory-recall-head"><div><b>{isGrammarPractice ? "테스트 전 문형 조립 미니연습" : "테스트 전 4지선다 기억 연결"}</b><span>{isGrammarPractice ? "뜻 암기가 아니라 실제 문장 안에서 문형을 완성합니다." : "실제 학습 단어로 만든 선택지에서 하나를 고르세요."}</span></div><strong>{completed} / {steps.length}</strong></div>
    <div className="memory-review-bar"><div><b>교습 내용은 접혀 있습니다</b><span>막힐 때만 다시 열어 기억을 연결하세요.</span></div><button type="button" aria-expanded={showLesson} onClick={() => setShowLesson((visible) => !visible)}>{showLesson ? "교습 내용 닫기" : "교습 다시 보기"}</button></div>
    {showLesson && <section className="memory-lesson-review" aria-label="교습 내용 다시 보기"><div className="memory-review-label">힌트용 교습 내용</div>{reviewContent}</section>}
    {step ? <>
      <div className="memory-stepper" aria-label={`미니문제 ${currentIndex + 1}/${steps.length}`}>{steps.map((item, index) => <span key={item.id} className={selected[item.id] ? "done" : index === currentIndex ? "current" : ""}>{selected[item.id] ? "✓" : index + 1}</span>)}</div>
      <div className="memory-recall-list"><section key={step.id} className={answered ? (isCorrect ? "answered correct" : "answered incorrect") : ""}>
        <span>{step.label}</span>
        {step.goal && <div className="question-goal compact"><span>출제 조건</span><b>{step.goal}</b></div>}
        <p className="memory-cue" lang={/[ぁ-んァ-ヶ一-龯]/u.test(step.prompt) ? "ja" : "ko"}>{step.prompt}</p>
        <small>{step.guide}</small>
        <div className="memory-choice-grid" role="group" aria-label={step.label}>{visibleOptions.map((option: TestOption, optionIndex: number) => {
          const optionIsCorrect = option.id === step.correctOptionId;
          const optionIsWrong = answered && option.id === selectedId && !optionIsCorrect;
          const stateClass = answered && optionIsCorrect ? "correct" : optionIsWrong ? "wrong" : selectedId === option.id ? "selected" : "";
          return <button key={option.id} type="button" className={stateClass} onClick={() => choose(step, option.id)} disabled={answered} aria-pressed={selectedId === option.id}><b>{optionIndex + 1}</b><span lang={/[ぁ-んァ-ヶ一-龯]/u.test(option.text) ? "ja" : "ko"}>{option.text}</span></button>;
        })}</div>
        {answered && <div className={"memory-feedback " + (isCorrect ? "correct" : "incorrect")} aria-live="polite"><strong>{isCorrect ? "정답입니다" : "오답입니다 · 정답 " + correctText}</strong><p>{step.explanation}</p></div>}
        {(currentIndex > 0 || (answered && currentIndex < steps.length - 1)) && <div className={`memory-step-actions ${currentIndex === 0 ? "forward-only" : ""}`}>
          {currentIndex > 0 && <button type="button" className="memory-previous" onClick={() => { setCurrentIndex((index) => index - 1); setShowLesson(false); }}><span aria-hidden="true">←</span>이전 문제</button>}
          {answered && currentIndex < steps.length - 1 && <button type="button" className="memory-next" onClick={() => { setCurrentIndex((index) => index + 1); setShowLesson(false); }}>다음 미니문제 <span aria-hidden="true">→</span></button>}
        </div>}
        {answered && currentIndex === steps.length - 1 && <div className="memory-finished" aria-live="polite"><b>{isGrammarPractice ? "문형 조립 연습을 마쳤습니다" : "기억 연결을 마쳤습니다"}</b><span>{card.deck === "vocabulary" ? "이 단어는 다른 단어와 섞인 읽기·뜻·표기 테스트로 다시 나타납니다." : "아래 버튼으로 정답을 모두 가린 첫 테스트를 시작하세요."}</span></div>}
      </section></div>
    </> : <div className="memory-practice-unavailable">선택지를 준비하지 못했습니다. 학습 화면을 다시 열어 주세요.</div>}
    <small className="memory-note">이 미니문제는 학습용이며 점수·정답률·SRS 간격에 기록되지 않습니다.</small>
  </div>;
}

function GrammarLesson({ fields, front }: { fields: Record<string, string>; front: string }) {
  return <div className="grammar-lesson">
    <div className="grammar-pattern"><span>오늘의 문법 뜻</span><h3>{fields["뜻"]}</h3><p>{explainGrammarTerms(fields["기능"])}</p></div>
    <div className="grammar-core"><div className="grammar-formula"><span>일본어 형태</span><p>{explainGrammarTerms(fields["문형"] || front)}</p></div><div><span>만드는 방법·붙이는 위치</span><p>{explainGrammarTerms(fields["접속"])}</p></div></div>
    <div className="grammar-guardrails"><div><span>사용 조건</span><p>{explainGrammarTerms(fields["제약"])}</p></div><div><span>말투·상황</span><p>{explainGrammarTerms(fields["사용 상황"])}</p></div><div><span>비슷한 문법과 차이</span><p>{explainGrammarTerms(fields["대조"])}</p></div><div className="mistake"><span>대표 오답</span><p>{explainGrammarTerms(fields["대표 오류"])}</p></div></div>
    <div className="grammar-practice-preview"><span>형태 확인 · 아직 무채점</span><p lang="ja">{front}</p><b lang="ja">정답: {fields["정답"]}{fields["허용 정답"] ? ` / ${fields["허용 정답"].replaceAll("｜", " / ")}` : ""}</b></div>
    <div className="grammar-example-grid">
      <GrammarExample title="기본 문형 예문" ruby={fields["예문 요미가나"] || fields["예문"] || ""} korean={fields["예문 한글 발음"]} meaning={fields["예문 뜻"]} />
      {fields["채팅 예문"] && fields["채팅 예문"] !== fields["예문"] && <GrammarExample title="친한 사이 표현 · 보통체" ruby={fields["채팅 요미가나"] || fields["채팅 예문"]} korean={fields["채팅 한글 발음"]} meaning={fields["채팅 예문 뜻"]} note="친구나 가까운 사이에서 쓰는 자연스러운 말투입니다." />}
    </div>
  </div>;
}

function GrammarExample({ title, ruby, korean, meaning, note, highlights = [] }: { title: string; ruby: string; korean: string; meaning: string; note?: string; highlights?: string[] }) {
  return <GrammarExampleSession key={`${ruby}\u0000${highlights.join("\u0000")}`} title={title} ruby={ruby} korean={korean} meaning={meaning} note={note} highlights={highlights} />;
}

function GrammarExampleSession({ title, ruby, korean, meaning, note, highlights }: { title: string; ruby: string; korean: string; meaning: string; note?: string; highlights: string[] }) {
  const [koreanVisible, setKoreanVisible] = useState(false);
  return <div className="grammar-example">
    <span>{title}</span>
    <p className={`grammar-example-japanese ${koreanVisible ? "korean-aligned" : ""}`} lang="ja"><InteractiveFurigana value={ruby} highlights={highlights} showKorean={koreanVisible} /></p>
    <small className="furigana-guide">읽기가 필요한 한자어만 누르면 그 단어 위에 요미가나가 표시됩니다.</small>
    {korean && <button type="button" className="reading-reveal" onClick={() => setKoreanVisible((visible) => !visible)} aria-expanded={koreanVisible}>{koreanVisible ? "한글 발음 숨기기" : "한글 발음 보기"}</button>}
    {meaning && <dl className="grammar-example-support"><div><dt>한국어 뜻</dt><dd>{meaning}</dd></div></dl>}
    {note && <small>{note}</small>}
  </div>;
}

function GrammarExplanation({ fields }: { fields: Record<string, string> }) {
  return <div className="grammar-explanation explanation-sheet">
    <div className="grammar-explanation-head"><span>문법 해설</span><b>{fields["뜻"]}</b><p>{explainGrammarTerms(fields["기능"])}</p><small><em>일본어 형태</em>{explainGrammarTerms(fields["문형"])}</small></div>
    <div className="grammar-explanation-grid"><div><span>만드는 방법</span><p>{explainGrammarTerms(fields["접속"])}</p></div><div><span>구별</span><p>{explainGrammarTerms(fields["대조"])}</p></div><div className="mistake"><span>이번에 확인할 오류</span><p>{explainGrammarTerms(fields["대표 오류"])}</p></div></div>
    <div className="grammar-answer-example"><GrammarExample title="정답 예문" ruby={fields["예문 요미가나"] || fields["예문"] || ""} korean={fields["예문 한글 발음"]} meaning={fields["예문 뜻"]} /></div>
  </div>;
}

function ProfileDialog({ profile, onClose, onChanged }: { profile: Profile; onClose: () => void; onChanged: (overview: Overview) => void }) {
  const [manager, setManager] = useState<ProfileManager | null>(null);
  const [form, setForm] = useState(profile);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const backupFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void api<{ profiles: ProfileManager }>("/api/profiles")
      .then((result) => {
        if (!active) return;
        setManager(result.profiles);
        setForm(result.profiles.active);
      })
      .catch((reason) => {
        if (active) setMessage(reason instanceof Error ? reason.message : "프로필을 불러오지 못했습니다.");
      });
    return () => { active = false; };
  }, []);

  async function change(action: string, payload: Record<string, unknown> = {}) {
    setBusy(true); setMessage("");
    try {
      const result = await api<{ profiles: ProfileManager; overview: Overview }>("/api/profiles", { method: "POST", body: JSON.stringify({ action, ...payload }) });
      setManager(result.profiles);
      setForm(result.profiles.active);
      setCreating(false);
      onChanged(result.overview);
      setMessage(action === "create" ? "새 프로필을 만들고 전환했습니다." : action === "switch" ? "프로필을 전환했습니다." : action === "archive" ? "프로필을 보관했습니다." : "프로필 설정을 저장했습니다.");
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "프로필 작업에 실패했습니다."); }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    await change(creating ? "create" : "update", creating ? { profile: form } : { profileId: form.id, profile: form });
  }

  async function backup(action: "create" | "restore", filename?: string) {
    if (action === "restore" && !window.confirm(`${filename} 백업으로 복원할까요? 현재 상태는 복원 직전에 한 번 더 백업됩니다.`)) return;
    setBusy(true); setMessage("");
    try {
      const result = await api<{ profiles: ProfileManager; overview?: Overview; backup?: BackupRecord }>("/api/backups", { method: "POST", body: JSON.stringify({ action, filename }) });
      setManager(result.profiles);
      if (result.overview) { onChanged(result.overview); setForm(result.profiles.active); }
      setMessage(action === "create" ? "백업 생성과 무결성 검증을 완료했습니다." : "백업 복원과 재검증을 완료했습니다.");
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "백업 작업에 실패했습니다."); }
    finally { setBusy(false); }
  }

  async function importBackup(file?: File) {
    if (!file) return;
    if (!window.confirm("이 백업 파일로 브라우저의 현재 학습 상태를 교체할까요?")) return;
    setBusy(true); setMessage("");
    try {
      const { importBrowserBackup } = await import("./browser-api");
      const restored = await importBrowserBackup(file);
      const profiles = await api<{ profiles: ProfileManager }>("/api/profiles");
      setManager(profiles.profiles);
      setForm(profiles.profiles.active);
      onChanged(restored);
      setMessage("백업 파일을 복원하고 저장 상태를 재검증했습니다.");
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "백업 파일 복원에 실패했습니다."); }
    finally {
      setBusy(false);
      if (backupFileRef.current) backupFileRef.current.value = "";
    }
  }

  const activeProfiles = manager?.items.filter((item) => !item.archived) || [];
  return <div className="study-overlay" role="dialog" aria-modal="true" aria-label="프로필 및 백업 관리"><div className="profile-dialog profile-manager"><header><div className="dialog-heading"><BackButton label="설정 닫기" onClick={onClose} className="dialog-back-button" /><p className="eyebrow">LOCAL PROFILE · VERSION 1.0</p><h2>프로필별 학습 관리</h2></div><button type="button" className="close-button" onClick={onClose} aria-label="프로필 설정 닫기">×</button></header>
    <p className="privacy-note">{BROWSER_STORAGE_MODE ? "로그인 없이 이 브라우저의 IndexedDB에 프로필별 카드·복습·오답·진도를 자동 저장합니다. 다른 기기로 옮길 때는 백업 파일을 사용하세요." : "로그인 없이 이 PC의 로컬 데이터베이스에서 프로필별 카드·복습·오답·진도를 서로 분리해 관리합니다."}</p>
    {message && <p className="profile-message" role="status">{message}</p>}
    <section className="profile-list-section"><div className="profile-section-heading"><div><span>학습자</span><h3>프로필 선택</h3></div><button type="button" onClick={() => { setCreating(true); setForm({ ...profile, id: 0, name: "새 학습자", archived: false, courseStart: new Date().toISOString().slice(0, 10), createdAt: "", updatedAt: "", lastUsedAt: "" }); }}>새 프로필</button></div>
      <div className="profile-list">{activeProfiles.map((item) => <article key={item.id} className={item.id === manager?.activeId ? "active" : ""}><div><b>{item.name}</b><span>{item.goal}</span><small>첫 테스트 {item.testedCards}장 · 재학습 {item.relearningCards}장</small></div><div>{item.id === manager?.activeId ? <em>사용 중</em> : <button type="button" disabled={busy} onClick={() => void change("switch", { profileId: item.id })}>전환</button>}{item.id !== manager?.activeId && activeProfiles.length > 1 && <button type="button" className="archive-profile" disabled={busy} onClick={() => void change("archive", { profileId: item.id })}>보관</button>}</div></article>)}</div>
    </section>
    <form className="profile-form" onSubmit={submit}><div className="profile-section-heading"><div><span>{creating ? "NEW PROFILE" : "ACTIVE PROFILE"}</span><h3>{creating ? "새 프로필 만들기" : "현재 프로필 설정"}</h3></div>{creating && <button type="button" onClick={() => { setCreating(false); setForm(manager?.active || profile); }}>취소</button>}</div>
      <div className="profile-form-grid"><label>표시 이름<input required value={form.name} maxLength={20} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><label>학습 시작일<input type="date" required value={form.courseStart} onChange={(event) => setForm({ ...form, courseStart: event.target.value })} /></label><label className="wide-field">목표<input required value={form.goal} maxLength={50} onChange={(event) => setForm({ ...form, goal: event.target.value })} /></label><label className="wide-field">학습 초점<input required value={form.focus} maxLength={50} onChange={(event) => setForm({ ...form, focus: event.target.value })} /></label><label>하루 단어<input type="number" min={1} max={100} value={form.dailyVocabulary} onChange={(event) => setForm({ ...form, dailyVocabulary: Number(event.target.value) })} /></label><label>하루 한자<input type="number" min={1} max={40} value={form.dailyKanji} onChange={(event) => setForm({ ...form, dailyKanji: Number(event.target.value) })} /></label></div>
      <button className="primary-button wide" disabled={busy}>{creating ? "프로필 생성 후 전환" : "현재 프로필 저장"}</button>
    </form>
    <section className="backup-section"><div className="profile-section-heading"><div><span>LOCAL BACKUP</span><h3>{BROWSER_STORAGE_MODE ? "백업 파일·복원" : "자동 백업·복원"}</h3></div><div className="backup-actions"><button type="button" disabled={busy} onClick={() => void backup("create")}>{BROWSER_STORAGE_MODE ? "백업 파일 저장" : "지금 백업"}</button>{BROWSER_STORAGE_MODE && <><button type="button" disabled={busy} onClick={() => backupFileRef.current?.click()}>백업 파일 가져오기</button><input ref={backupFileRef} type="file" accept="application/json,.json" hidden onChange={(event) => void importBackup(event.target.files?.[0])} /></>}</div></div><p>{BROWSER_STORAGE_MODE ? "학습 중에는 브라우저에 자동 저장됩니다. 브라우저 데이터 삭제나 기기 변경에 대비해 정기적으로 JSON 백업 파일을 내려받으세요." : "앱 시작 시 하루 한 번 자동 백업하며, 복원 전에도 안전 백업을 생성합니다."}</p>
      <div className="backup-list">{manager?.backups.slice(0, 5).map((item) => <article key={item.filename} className={item.ok ? "" : "invalid"}><div><b>{item.filename}</b><span>{item.ok ? `무결성 정상 · 카드 ${item.cards || 0}장 · 프로필 ${item.profiles || 0}개` : item.error}</span><small>{item.modifiedAt ? new Date(item.modifiedAt).toLocaleString("ko-KR") : "검증 실패"}{item.bytes ? ` · ${(item.bytes / 1024 / 1024).toFixed(1)}MB` : ""}</small></div>{item.ok && <button type="button" disabled={busy} onClick={() => void backup("restore", item.filename)}>복원</button>}</article>) || <div className="empty-state">백업 기록을 불러오는 중입니다.</div>}</div>
    </section>
  </div></div>;
}
