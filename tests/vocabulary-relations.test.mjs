import assert from "node:assert/strict";
import test from "node:test";

import { vocabularyRelationCatalog } from "../coach/content/vocabulary-relations.mjs";
import { seedCards } from "../coach/content/week01-04.mjs";
import { vocabularyRelations } from "../server/index.mjs";

function vocabularyCards() {
  return seedCards().filter((card) => card.deck === "vocabulary" && !card.suspended);
}

function backFields(back = "") {
  return Object.fromEntries(String(back).split("\n").map((line) => {
    const separator = line.indexOf(":");
    return separator < 0 ? ["", ""] : [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
  }).filter(([label, value]) => label && value));
}

test("every reviewed vocabulary relation points to two real 100-day vocabulary cards", () => {
  const cards = vocabularyCards();
  const byFront = new Map(cards.map((card) => [card.front, card]));
  const relationKeys = new Set();

  for (const relation of vocabularyRelationCatalog) {
    assert(byFront.has(relation.left), `${relation.left} vocabulary card is missing`);
    assert(byFront.has(relation.right), `${relation.right} vocabulary card is missing`);
    assert(["similar", "opposite"].includes(relation.type), `${relation.left}/${relation.right} has an invalid relation type`);
    for (const word of [relation.left, relation.right]) {
      const fields = backFields(byFront.get(word).back);
      for (const label of ["히라가나 읽기", "한국어식 발음", "단어 요미가나", "뜻"]) {
        assert(fields[label], `${word} is missing ${label}`);
      }
    }

    const key = `${relation.type}:${[relation.left, relation.right].sort((a, b) => a.localeCompare(b, "ja")).join("|")}`;
    assert(!relationKeys.has(key), `${key} is duplicated`);
    relationKeys.add(key);
  }
});

test("同僚 teaching content links 仲間 with furigana, pronunciation, meaning, and nuance", () => {
  const cards = vocabularyCards();
  const colleague = cards.find((card) => card.front === "同僚");
  const relations = vocabularyRelations(colleague, cards);
  const companion = relations.find((item) => item.type === "similar" && item.word === "仲間");

  assert.deepEqual(companion, {
    type: "similar",
    word: "仲間",
    reading: "なかま",
    pronunciation: "나카마",
    ruby: "仲[なか]間[ま]",
    meaning: "동료, 친구",
    note: "同僚는 같은 직장·조직의 동료, 仲間는 같은 활동·목표를 공유하는 동료나 친구에 가깝습니다.",
  });
});

test("opposite relations use the related card's current learning fields", () => {
  const cards = vocabularyCards();
  const safe = cards.find((card) => card.front === "安全");
  const danger = vocabularyRelations(safe, cards).find((item) => item.type === "opposite" && item.word === "危険");

  assert.equal(danger.reading, "きけん");
  assert.equal(danger.pronunciation, "키켄");
  assert.equal(danger.ruby, "危[き]険[けん]");
  assert.equal(danger.meaning, "위험하다");
});

test("relations are not attached to non-vocabulary cards", () => {
  assert.deepEqual(vocabularyRelations({ deck: "grammar", front: "〜ために", back: "" }, vocabularyCards()), []);
});
