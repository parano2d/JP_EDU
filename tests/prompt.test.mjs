import assert from "node:assert/strict";
import test from "node:test";
import { assessResponse, learningPractice, testPrompt } from "../server/index.mjs";
import { arrangePracticeOptions } from "../coach/content/practice-options.mjs";
import { seedCards } from "../coach/content/week01-04.mjs";

const candidates = [
  { id: "v2", deck: "vocabulary", front: "送る", back: "히라가나 읽기: おくる\n뜻: 보내다", reps: 0 },
  { id: "v3", deck: "vocabulary", front: "開く", back: "히라가나 읽기: ひらく\n뜻: 열다", reps: 0 },
  { id: "v4", deck: "vocabulary", front: "難しい", back: "히라가나 읽기: むずかしい\n뜻: 어렵다", reps: 0 },
];

test("learning connection creates three deterministic ungraded four-choice steps", () => {
  const result = learningPractice({
    id: "v1", deck: "vocabulary", front: "使う",
    back: "품사: 동사\n히라가나 읽기: つかう\n뜻: 사용하다", reps: 0,
  }, candidates);
  assert.equal(result.steps.length, 3);
  for (const step of result.steps) {
    assert.equal(step.options.length, 4);
    assert(step.options.some((option) => option.id === step.correctOptionId));
    assert(step.explanation);
  }
  assert.deepEqual(result.steps.map((step) => step.id), ["reading", "meaning", "form"]);
});

test("learning connection changes answer position and distractors between practice runs", () => {
  const moreCandidates = [
    ...candidates,
    { id: "v5", deck: "vocabulary", front: "会う", back: "히라가나 읽기: あう\n뜻: 만나다", reps: 0 },
    { id: "v6", deck: "vocabulary", front: "習う", back: "히라가나 읽기: ならう\n뜻: 배우다", reps: 0 },
    { id: "v7", deck: "vocabulary", front: "払う", back: "히라가나 읽기: はらう\n뜻: 지불하다", reps: 0 },
    { id: "v8", deck: "vocabulary", front: "拾う", back: "히라가나 읽기: ひろう\n뜻: 줍다", reps: 0 },
  ];
  const result = learningPractice({
    id: "v1", deck: "vocabulary", front: "使う",
    back: "품사: 동사\n히라가나 읽기: つかう\n뜻: 사용하다", reps: 0,
  }, moreCandidates);
  const step = result.steps[0];
  assert(step.optionPool.length > 4);
  const first = arrangePracticeOptions(step, "v1", 1);
  const second = arrangePracticeOptions(step, "v1", 2);
  assert.equal(first.length, 4);
  assert.equal(second.length, 4);
  assert(first.some((option) => option.id === step.correctOptionId));
  assert(second.some((option) => option.id === step.correctOptionId));
  assert.notEqual(first.findIndex((option) => option.id === step.correctOptionId), second.findIndex((option) => option.id === step.correctOptionId));
  assert.notDeepEqual(first.map((option) => option.id).sort(), second.map((option) => option.id).sort());
});

test("all grammar learning practices expose a unique nonleaking goal and three different prompts", () => {
  const grammarCards = seedCards().filter((card) => card.deck === "grammar");
  assert.equal(grammarCards.length, 180);

  for (const card of grammarCards) {
    const result = learningPractice(card, grammarCards);
    const answer = card.back.match(/^정답:\s*(.+)$/mu)?.[1] || "";
    const answerParts = answer.split("、").filter(Boolean);
    assert.equal(result.steps.length, 3, card.id);
    assert.equal(result.steps[0].id, "blank", card.id);
    assert(["transfer", "nuance"].includes(result.steps[1].id), card.id);
    assert(["context", "production"].includes(result.steps[2].id), card.id);
    assert.equal(result.steps[0].prompt, card.front, card.id);
    assert.match(result.steps[0].guide, /빈칸/u, card.id);
    assert.equal(new Set(result.steps.map((step) => step.prompt)).size, 3, `${card.id}: duplicate practice prompts`);
    for (const step of result.steps) {
      assert(step.goal, `${card.id}:${step.id}: goal missing`);
      for (const answerPart of answerParts) {
        assert(!step.goal.includes(answerPart), `${card.id}:${step.id}: goal leaks ${answerPart}`);
      }
      assert.equal(step.options.length, 4, `${card.id}:${step.id}`);
      assert(step.options.some((option) => option.id === step.correctOptionId), `${card.id}:${step.id}`);
      assert(step.explanation, `${card.id}:${step.id}`);
    }

    for (const reps of [0, 1, 3]) {
      const prompt = testPrompt({ ...card, reps }, grammarCards).publicPrompt;
      assert(prompt.goal, `${card.id}:${prompt.mode}: strict-test goal missing`);
      for (const answerPart of answerParts) {
        assert(!prompt.goal.includes(answerPart), `${card.id}:${prompt.mode}: goal leaks ${answerPart}`);
      }
    }
  }

  const deshita = grammarCards.find((card) => card.id === "grammar-w01-003");
  const deshitaSteps = learningPractice(deshita, grammarCards).steps;
  assert.deepEqual(deshitaSteps.map((step) => step.id), ["blank", "transfer", "context"]);
  assert.match(deshitaSteps[0].goal, /정중한 과거 긍정/u);
  assert.equal(deshitaSteps[0].prompt, "昨日は休み（　）。");
  assert.equal(deshitaSteps[1].prompt, "昨日は静か（　）。");
  assert.equal(deshitaSteps[2].prompt, "今日は出勤日です。でも、昨日は会社が休み（　）。");
  assert(deshitaSteps.every((step) => step.options.find((option) => option.id === step.correctOptionId)?.text === "でした"));
});

test("kanji vocabulary first test requires one exact hiragana reading", () => {
  const result = testPrompt({
    id: "v1", deck: "vocabulary", front: "使う",
    back: "히라가나 읽기: つかう\n뜻: 사용하다, 쓰다", reps: 0,
  }, candidates);
  assert.equal(result.publicPrompt.mode, "reading-input");
  assert.equal(result.publicPrompt.expectedFormat, "히라가나");
  assert.match(result.publicPrompt.hint, /읽기 길이: 3박\(모라\)/u);
  assert.match(result.publicPrompt.hint, /시작 소리: つ/u);
  assert.deepEqual(result.answer.acceptedAnswers, ["つかう"]);
  assert(!("acceptedAnswers" in result.publicPrompt));
});

test("katakana first test produces the Japanese spelling from meaning", () => {
  const result = testPrompt({
    id: "loan1", deck: "vocabulary", front: "コンピューター",
    back: "히라가나 읽기: こんぴゅーたー\n뜻: 컴퓨터", reps: 0,
  }, candidates);
  assert.equal(result.publicPrompt.mode, "production-input");
  assert.equal(result.publicPrompt.expectedFormat, "가타카나");
  assert.deepEqual(result.answer.acceptedAnswers, ["コンピューター"]);
});

test("hiragana-only vocabulary first facet tests Korean meaning instead of copying the visible reading", () => {
  const result = testPrompt({
    id: "kana1", deck: "vocabulary", front: "なるべく",
    back: "품사: 부사\n히라가나 읽기: なるべく\n뜻: 가능한 한\n예문 뜻: 가능한 한 빨리 답장해 주세요.", reps: 0,
  }, candidates, { facet: "reading" });
  assert.equal(result.publicPrompt.mode, "meaning-input");
  assert.equal(result.publicPrompt.label, "한국어 뜻 쓰기");
  assert.equal(result.publicPrompt.expectedFormat, "한국어");
  assert.equal(result.publicPrompt.cue, "なるべく");
  assert.match(result.publicPrompt.hint, /품사: 부사/u);
  assert.match(result.publicPrompt.hint, /예문 맥락: （뜻） 빨리 답장해 주세요/u);
  assert.match(result.publicPrompt.hint, /뜻의 첫 음절: 가/u);
  assert(!result.publicPrompt.hint.includes("가능한 한"));
  assert.deepEqual(result.answer.acceptedAnswers, ["가능한 한"]);
});

test("katakana first facet asks for katakana production instead of a reading transcription", () => {
  const result = testPrompt({
    id: "loan1", deck: "vocabulary", front: "コンピューター",
    back: "히라가나 읽기: こんぴゅーたー\n뜻: 컴퓨터", reps: 0,
  }, candidates, { facet: "reading" });
  assert.equal(result.publicPrompt.mode, "production-input");
  assert.equal(result.publicPrompt.expectedFormat, "가타카나");
  assert.equal(result.publicPrompt.cue, "컴퓨터");
  assert.deepEqual(result.answer.acceptedAnswers, ["コンピューター"]);
});

test("all vocabulary meaning hints provide context without exposing a complete accepted answer", () => {
  const vocabularyCards = seedCards().filter((card) => card.deck === "vocabulary");
  assert.equal(vocabularyCards.length, 4000);
  for (const card of vocabularyCards) {
    const result = testPrompt(card, [], { facet: "meaning" });
    const normalizedHint = result.publicPrompt.hint.replace(/[\s、，,.!?！？（）]/gu, "");
    assert.match(result.publicPrompt.hint, /품사:|범주:/u, card.id);
    for (const accepted of result.answer.acceptedAnswers) {
      const normalizedAnswer = accepted.replace(/[\s、，,.!?！？（）]/gu, "");
      if ([...normalizedAnswer].length < 2) continue;
      assert(!normalizedHint.includes(normalizedAnswer), `${card.id}: hint exposes ${accepted}`);
    }
  }
});

test("later meaning review can use deterministic four-choice answers", () => {
  const result = testPrompt({
    id: "v1", deck: "vocabulary", front: "使う",
    back: "히라가나 읽기: つかう\n뜻: 사용하다", reps: 2,
  }, candidates);
  assert.equal(result.publicPrompt.kind, "choice");
  assert.equal(result.publicPrompt.options.length, 4);
  assert(result.answer.correctOptionId);
  assert(result.publicPrompt.options.some((option) => option.id === result.answer.correctOptionId));
});

test("meaning input accepts only curated Korean meaning aliases", () => {
  const card = {
    id: "loan-alias", deck: "vocabulary", front: "スケジュール",
    back: "히라가나 읽기: すけじゅーる\n뜻: 일정\n허용 뜻: 스케줄", reps: 1,
  };
  const answer = testPrompt(card, candidates).answer;

  assert.equal(answer.mode, "meaning-input");
  assert.deepEqual(answer.acceptedAnswers, ["일정", "스케줄"]);
  assert.equal(assessResponse(answer, { response: "스케줄", firstActionMs: 2_000, elapsedMs: 7_000 }).correct, true);
  assert.equal(assessResponse(answer, { response: "계획", firstActionMs: 2_000, elapsedMs: 7_000 }).correct, false);
});

test("Korean meaning input gives conservative partial credit with a visible grading basis", () => {
  const answer = testPrompt({
    id: "kana1", deck: "vocabulary", front: "なるべく",
    back: "품사: 부사\n히라가나 읽기: なるべく\n뜻: 가능한 한\n허용 뜻: 되도록｜되도록이면｜될 수 있는 한｜가급적", reps: 1,
  }, candidates, { facet: "meaning" }).answer;

  const partial = assessResponse(answer, { response: "가능한", firstActionMs: 2_000, elapsedMs: 7_000 });
  assert.equal(partial.correct, true);
  assert.equal(partial.matchType, "partial");
  assert.equal(partial.rating, "hard");
  assert.equal(partial.memoryLabel, "뜻은 기억 · 표현 보완");
  assert.equal(partial.matchedAnswer, "가능한 한");
  assert.match(partial.feedback.basis, /부분 정답/u);
  assert.match(partial.feedback.correction, /‘한’을 추가/u);

  const acceptedAlias = assessResponse(answer, { response: "되도록", firstActionMs: 2_000, elapsedMs: 7_000 });
  assert.equal(acceptedAlias.correct, true);
  assert.equal(acceptedAlias.matchType, "exact");

  const wrong = assessResponse(answer, { response: "불가능한", firstActionMs: 2_000, elapsedMs: 7_000 });
  assert.equal(wrong.correct, false);
  assert.equal(wrong.matchType, "incorrect");
  assert.match(wrong.feedback.basis, /일치하지 않습니다/u);

  const nounAnswer = { kind: "input", mode: "meaning-input", acceptedAnswers: ["사과"], correctOptionId: null };
  assert.equal(assessResponse(nounAnswer, { response: "사과하다", firstActionMs: 2_000, elapsedMs: 7_000 }).correct, false);
});

test("Japanese input stays strict but gives one unrevealed typo retry", () => {
  const answer = {
    kind: "input", mode: "reading-input", acceptedAnswers: ["のりかえる"], correctOptionId: null,
  };
  const result = assessResponse(answer, { response: "とりかえる", firstActionMs: 2_000, elapsedMs: 7_000 });
  assert.equal(result.correct, false);
  assert.equal(result.matchType, "incorrect");
  assert.equal(result.retryWithoutReveal, true);
  assert.equal(result.rating, null);
  assert.equal(result.feedback.correction, "");

  const confirmedWrong = assessResponse(answer, {
    response: "とりかえる", firstActionMs: 2_000, elapsedMs: 7_000, retryUsed: true,
  });
  assert.equal(confirmedWrong.rating, "again");
  assert.match(confirmedWrong.feedback.correction, /‘と’.*‘の’/u);
});

test("grammar input names one exact Japanese answer format", () => {
  const result = testPrompt({
    id: "g1", deck: "grammar", front: "今日は忙しく（　）。",
    back: "문형: い形容詞＋くないです\n정답: ないです\n허용 정답: ありません\n기능: い형용사 현재 부정\n접속: い→くないです\n오답 선지: なかったです｜ではありません｜ません", reps: 0,
  });
  assert.equal(result.publicPrompt.mode, "grammar-form-input");
  assert.equal(result.publicPrompt.expectedFormat, "일본어 문법 표현");
  assert.deepEqual(result.answer.acceptedAnswers, ["ないです", "ありません"]);
});

const structuredGrammarBack = [
  "문형: 目的地＋に／へ・手段＋で",
  "정답: に、で",
  "허용 정답: へ、で",
  "기능: 목적지와 수단을 구별한다.",
  "접속: 장소＋に／へ＋수단＋で",
  "오답 선지: で、に｜を、へ｜から、まで",
  "배열 조각: 毎朝｜会社へ｜電車で｜行きます",
  "배열 정답: 毎朝会社へ電車で行きます。",
  "텍스트 문제: 会社は遠いです。毎朝会社（　）電車（　）行きます。",
  "텍스트 정답: へ、で",
  "텍스트 선지: へ、で｜で、へ｜を、に｜から、まで",
  "산출 지시: 매일 아침 회사에 전철로 갑니다.",
  "산출 정답: 毎朝会社へ電車で行きます。",
].join("\n");

test("multi-blank grammar requires the complete ordered answer", () => {
  const answer = testPrompt({ id: "g2", deck: "grammar", front: "会社（　）電車（　）行きます。", back: structuredGrammarBack, reps: 0 }).answer;
  assert.deepEqual(answer.acceptedAnswers, ["に、で", "へ、で"]);
  assert.equal(assessResponse(answer, { response: "に", firstActionMs: 2_000, elapsedMs: 4_000 }).correct, false);
  assert.equal(assessResponse(answer, { response: "に、で", firstActionMs: 2_000, elapsedMs: 4_000 }).correct, true);
});

test("grammar review rotates through curated choice, sentence order, text grammar, and production", () => {
  const card = { id: "g2", deck: "grammar", front: "会社（　）電車（　）行きます。", back: structuredGrammarBack };
  const choice = testPrompt({ ...card, reps: 1 }).publicPrompt;
  assert.equal(choice.mode, "grammar-choice");
  assert.equal(choice.options.length, 4);
  assert(choice.options.some((option) => option.text === "で、に"));

  const order = testPrompt({ ...card, reps: 2 }).answer;
  assert.equal(order.kind, "order");
  assert.equal(order.mode, "grammar-order");
  assert.equal(order.options.length, 4);
  assert.equal(assessResponse(order, { response: "毎朝会社へ電車で行きます", firstActionMs: 4_000, elapsedMs: 18_000 }).correct, true);

  const text = testPrompt({ ...card, reps: 3 }).publicPrompt;
  assert.equal(text.kind, "choice");
  assert.equal(text.mode, "grammar-text-choice");
  assert.match(text.cue, /会社は遠い/);

  const production = testPrompt({ ...card, reps: 4 }).answer;
  assert.equal(production.mode, "grammar-production");
  assert.deepEqual(production.acceptedAnswers, ["毎朝会社へ電車で行きます。"]);
});

test("sentence correction keeps Japanese commas inside the answer and accepts harmless typography differences", () => {
  const answer = testPrompt({
    id: "line1", deck: "line_error",
    front: "‘지금 돌아갈 준비를 하고 있습니다’를 자연스러운 일본어로 입력하세요.",
    back: "정답: 今、帰る準備をしています。\n다른 표현: 今、帰る準備中です。\n주의: 準備中しています ×",
    reps: 2,
  }).answer;

  assert.deepEqual(answer.acceptedAnswers, ["今、帰る準備をしています。", "今、帰る準備中です。"]);
  assert.equal(assessResponse(answer, { response: "今、帰る準備をしています。", firstActionMs: 2_000, elapsedMs: 12_000 }).correct, true);
  assert.equal(assessResponse(answer, { response: "今 帰る準備をしています", firstActionMs: 2_000, elapsedMs: 12_000 }).correct, true);
  assert.equal(assessResponse(answer, { response: "「今、帰る準備中です。」", firstActionMs: 2_000, elapsedMs: 12_000 }).correct, true);
  assert.equal(assessResponse(answer, { response: "今", firstActionMs: 2_000, elapsedMs: 12_000 }).correct, false);
  assert.equal(assessResponse(answer, { response: "帰る準備をしています", firstActionMs: 2_000, elapsedMs: 12_000 }).correct, false);
  assert.equal(assessResponse(answer, { response: "今、帰る準備がしています。", firstActionMs: 2_000, elapsedMs: 12_000 }).correct, false);
});

test("correction prompts recognize answer-example fields and ask only for a blank expression", () => {
  const answer = testPrompt({
    id: "line2", deck: "line_error", front: "日本語を毎日（　）。",
    back: "정답 예: 勉強しています\n포인트: 계속되는 습관은 ～ています로 자연스럽게 표현 가능",
    reps: 0,
  }).answer;

  assert.equal(answer.label, "빈칸 표현 쓰기");
  assert.equal(answer.expectedFormat, "일본어 표현");
  assert.deepEqual(answer.acceptedAnswers, ["勉強しています"]);
  assert.equal(assessResponse(answer, { response: "勉強しています。", firstActionMs: 2_000, elapsedMs: 8_000 }).correct, true);
});

test("automatic memory rating follows correctness, hint use, and active recall time", () => {
  const answer = testPrompt({
    id: "v1", deck: "vocabulary", front: "使う",
    back: "히라가나 읽기: つかう\n뜻: 사용하다", reps: 0,
  }, candidates).answer;

  assert.equal(assessResponse(answer, { response: "つかう", firstActionMs: 2_000, elapsedMs: 6_000 }).rating, "easy");
  assert.equal(assessResponse(answer, { response: "つかう", firstActionMs: 6_000, elapsedMs: 14_000 }).rating, "good");
  assert.equal(assessResponse(answer, { response: "つかう", firstActionMs: 4_000, elapsedMs: 14_000, hintUsed: true }).rating, "hard");
  assert.equal(assessResponse(answer, { response: "つか우", firstActionMs: 2_000, elapsedMs: 6_000 }).retryWithoutReveal, true);
  assert.equal(assessResponse(answer, { response: "つか우", firstActionMs: 2_000, elapsedMs: 6_000, retryUsed: true }).rating, "again");
  assert.equal(assessResponse(answer, { gaveUp: true, firstActionMs: 11_000, elapsedMs: 11_000 }).rating, "again");
});

test("automatic memory rating separates recall from keyboard typing and scales by answer length", () => {
  const shortAnswer = {
    kind: "input", mode: "reading-input", acceptedAnswers: ["つかう"], correctOptionId: null,
  };
  const longAnswer = {
    kind: "input", mode: "grammar-production", acceptedAnswers: ["毎朝会社へ電車で行きます"], correctOptionId: null,
  };
  const shortResult = assessResponse(shortAnswer, { response: "つかう", firstActionMs: 4_000, elapsedMs: 14_000 });
  const longResult = assessResponse(longAnswer, { response: "毎朝会社へ電車で行きます", firstActionMs: 4_000, elapsedMs: 35_000 });
  assert.equal(shortResult.rating, "easy");
  assert.equal(longResult.rating, "easy");
  assert.equal(shortResult.typingMs, 10_000);
  assert.equal(longResult.typingMs, 31_000);
  assert(longResult.thresholds.inputLength > shortResult.thresholds.inputLength);
  assert(longResult.thresholds.easyTypingMs > shortResult.thresholds.easyTypingMs);
});
