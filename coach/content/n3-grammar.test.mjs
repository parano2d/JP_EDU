import assert from "node:assert/strict";
import test from "node:test";
import { grammarBack, grammarExampleKorean, grammarMasteryTarget, grammarRoadmap, reviewedGrammarCards, validateGrammarCurriculum } from "./n3-grammar.mjs";

test("grammar roadmap contains 180 curated concepts", () => {
  assert.equal(grammarMasteryTarget, 180);
  assert.equal(grammarRoadmap.length, 180);
});

test("reviewed grammar curriculum contains 180 complete five-mode cards", () => {
  const validation = validateGrammarCurriculum();
  assert.equal(validation.ok, true, validation.errors.join("\n"));
  assert.equal(reviewedGrammarCards.length, 180);
  for (const card of reviewedGrammarCards) {
    const back = grammarBack(card);
    assert.match(back, /문형:/);
    assert.match(back, /예문 요미가나:/);
    assert.match(back, /예문 한글 발음:/);
    assert.match(back, /예문 뜻:/);
    if (card.chatExample) {
      assert.match(back, /채팅 한글 발음:/);
      assert.match(back, /채팅 예문 뜻:/);
      assert.notEqual(card.chatExample, card.example, `${card.id} must not repeat the basic example as a chat example`);
      assert.ok(card.chatRuby);
      assert.ok(card.chatMeaning);
    }
    assert.match(back, /오답 선지:/);
    assert.match(back, /배열 정답:/);
    assert.match(back, /텍스트 정답:/);
    assert.match(back, /산출 정답:/);
  }
});

test("casual examples are optional, reviewed, and never fake duplicates", () => {
  const casual = reviewedGrammarCards.filter((card) => card.chatExample);
  assert.ok(casual.length > 0);
  assert.equal(casual.some((card) => card.id === "grammar-w02-001" && card.chatExample === "駅で先生に会ったよ。"), true);
  assert.deepEqual(reviewedGrammarCards.filter((card) => card.chatExample === card.example), []);
});

test("grammar roadmap has no accidental normalized duplicates", () => {
  const normalized = new Map();
  for (const point of grammarRoadmap) {
    const key = point.form
      .replaceAll("代わり", "かわり")
      .replace(/[～〜\s＋／]/gu, "")
      .replace(/（限定）|（他に方法なし）/gu, (label) => label);
    assert.equal(normalized.has(key), false, `${point.form} duplicates ${normalized.get(key) || "another point"}`);
    normalized.set(key, point.form);
  }
});

test("grammar examples derive Korean pronunciation while respecting written particles", () => {
  assert.equal(grammarExampleKorean("友達[ともだち]は会社員[かいしゃいん]です。"), "토모다치와카이샤인데스");
  assert.equal(grammarExampleKorean("東京[とうきょう]へ行[い]きます。"), "토우쿄우에이키마스");
});

test("multi-blank reviewed cards store a complete canonical answer", () => {
  const multiBlank = reviewedGrammarCards.filter((card) => (card.front.match(/（　）/gu) || []).length > 1);
  assert(multiBlank.length >= 3);
  for (const card of multiBlank) assert.match(card.answer, /、/u, `${card.id} must answer every blank in order`);
});
