import assert from "node:assert/strict";
import test from "node:test";

import { kanjiComposition } from "../server/index.mjs";
import { seedCards } from "../coach/content/week01-04.mjs";

test("a compound kanji lesson exposes every character's reading and meaning", () => {
  const electric = {
    id: "electric", deck: "kanji", front: "電",
    back: "뜻: 번개 전\n음독: でん\n훈독: —\n핵심 단어: 電車（でんしゃ）\n단어 요미가나: 電[でん]車[しゃ]\n한국어식 발음: 덴샤\n단어 뜻: 전철",
  };
  const vehicle = {
    id: "vehicle", deck: "kanji", front: "車",
    back: "뜻: 수레 차\n음독: しゃ\n훈독: くるま\n핵심 단어: 汽車（きしゃ）\n단어 요미가나: 汽[き]車[しゃ]\n한국어식 발음: 키샤\n단어 뜻: 기차",
  };

  assert.deepEqual(kanjiComposition(electric, [electric, vehicle]), {
    word: "電車",
    reading: "でんしゃ",
    pronunciation: "덴샤",
    meaning: "전철",
    readingGroups: [],
    characters: [
      { character: "電", readingInWord: "でん", readingGroup: "", meaning: "번개 전", onyomi: "でん", kunyomi: "—", isTarget: true, available: true },
      { character: "車", readingInWord: "しゃ", readingGroup: "", meaning: "수레 차", onyomi: "しゃ", kunyomi: "くるま", isTarget: false, available: true },
    ],
  });
});

test("whole-word readings stay grouped instead of inventing per-character readings", () => {
  const wind = {
    id: "wind", deck: "kanji", front: "風",
    back: "뜻: 바람 풍\n음독: ふう\n훈독: かぜ\n핵심 단어: 風邪（かぜ）\n단어 요미가나: 風邪[かぜ]\n한국어식 발음: 카제\n단어 뜻: 감기",
  };
  const wicked = {
    id: "wicked", deck: "kanji", front: "邪",
    back: "뜻: 간사할 사\n음독: じゃ\n훈독: よこしま\n핵심 단어: 邪魔（じゃま）\n단어 요미가나: 邪[じゃ]魔[ま]\n한국어식 발음: 자마\n단어 뜻: 방해",
  };
  const result = kanjiComposition(wind, [wind, wicked]);

  assert.deepEqual(result.readingGroups, [{ word: "風邪", reading: "かぜ" }]);
  assert.deepEqual(result.characters.map((item) => [item.character, item.readingInWord, item.readingGroup]), [
    ["風", "", "風邪"], ["邪", "", "風邪"],
  ]);
  assert.equal(result.characters[0].meaning, "바람 풍");
  assert.equal(result.characters[1].meaning, "간사할 사");
});

test("non-kanji cards do not receive a kanji composition", () => {
  assert.equal(kanjiComposition({ deck: "vocabulary", front: "電車", back: "" }), null);
});

test("all 1,000 kanji cards have complete core-word component references", () => {
  const cards = seedCards().filter((card) => card.deck === "kanji" && !card.suspended);
  assert.equal(cards.length, 1_000);
  for (const card of cards) {
    const result = kanjiComposition(card, cards);
    assert(result.characters.length > 0, `${card.id} has no component characters`);
    for (const item of result.characters) {
      assert(item.available, `${card.id} ${result.word}: ${item.character} reference is missing`);
      assert(item.meaning !== "미등록", `${card.id} ${result.word}: ${item.character} meaning is missing`);
      assert(item.readingInWord || item.readingGroup, `${card.id} ${result.word}: ${item.character} word reading is missing`);
    }
  }
});
