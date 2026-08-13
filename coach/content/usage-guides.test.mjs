import assert from "node:assert/strict";
import test from "node:test";

import { vocabularyUsageGuide } from "./usage-guides.mjs";

function completed(guide) {
  return Object.fromEntries(guide.rows.map((item) => [item.form, item.completed]));
}

test("godan, ichidan, and irregular verbs build verified complete forms", () => {
  assert.deepEqual(completed(vocabularyUsageGuide({ word: "書く", reading: "かく", pos: "동사", rawPos: ["v5k", "vt"] })), {
    "사전형": "書く", "정중형": "書きます", "부정형": "書かない", "て형": "書いて", "과거형": "書いた", "과거 부정형": "書かなかった",
  });
  assert.deepEqual(completed(vocabularyUsageGuide({ word: "食べる", reading: "たべる", pos: "동사", rawPos: ["v1", "vt"] })), {
    "사전형": "食べる", "정중형": "食べます", "부정형": "食べない", "て형": "食べて", "과거형": "食べた", "과거 부정형": "食べなかった",
  });
  assert.equal(completed(vocabularyUsageGuide({ word: "来る", reading: "くる", pos: "동사", rawPos: ["vk", "vi"] }))["부정형"], "来ない");
  assert.equal(completed(vocabularyUsageGuide({ word: "勉強する", reading: "べんきょうする", pos: "동사", rawPos: ["vs-i", "vt"] }))["て형"], "勉強して");
  assert.equal(completed(vocabularyUsageGuide({ word: "講ずる", reading: "こうずる", pos: "동사", rawPos: ["vz", "vt"] }))["정중형"], "講じます");
});

test("special godan verbs do not inherit the ordinary sound change", () => {
  const iku = completed(vocabularyUsageGuide({ word: "行く", reading: "いく", pos: "동사", rawPos: ["v5k-s", "vi"] }));
  assert.equal(iku["て형"], "行って");
  assert.equal(iku["과거형"], "行った");
  const tou = completed(vocabularyUsageGuide({ word: "問う", reading: "とう", pos: "동사", rawPos: ["v5u-s", "vt"] }));
  assert.equal(tou["て형"], "問うて");
  assert.equal(tou["과거형"], "問うた");
  assert.equal(completed(vocabularyUsageGuide({ word: "である", reading: "である", pos: "동사", rawPos: ["v5r-i"] }))["부정형"], "ではない");
});

test("adjectives, nouns, adverbs, and suru nouns use dedicated tables", () => {
  const iAdjective = completed(vocabularyUsageGuide({ word: "高い", reading: "たかい", pos: "い형용사", rawPos: ["adj-i"] }));
  assert.equal(iAdjective["부정형"], "高くない");
  assert.equal(iAdjective["연결형"], "高くて");
  assert.equal(completed(vocabularyUsageGuide({ word: "良い", reading: "よい", pos: "い형용사", rawPos: ["adj-i"] }))["과거형"], "よかった");
  assert.equal(completed(vocabularyUsageGuide({ word: "静か", reading: "しずか", pos: "な형용사", rawPos: ["adj-na"] }))["명사 수식형"], "静かな");
  assert.equal(completed(vocabularyUsageGuide({ word: "同じ", reading: "おなじ", pos: "な형용사", rawPos: ["adj-na"] }))["명사 수식형"], "同じ");
  assert.equal(vocabularyUsageGuide({ word: "時間", reading: "じかん", pos: "명사", rawPos: ["n"] }).kind, "connection");
  assert.equal(vocabularyUsageGuide({ word: "ゆっくり", reading: "ゆっくり", pos: "부사", rawPos: ["adv-to"] }).rows.at(-1).completed, "ゆっくりと");
  assert.equal(completed(vocabularyUsageGuide({ word: "復習", reading: "ふくしゅう", pos: "명사·する동사", rawPos: ["n", "vs"] }))["정중형"], "復習します");
});

test("unknown morphology never fabricates conjugations", () => {
  const guide = vocabularyUsageGuide({ word: "テスト", reading: "てすと", pos: "동사", rawPos: [] });
  assert.equal(guide.reviewStatus, "needs-review");
  assert.deepEqual(guide.rows.map((item) => item.form), ["사전형"]);
});

test("all major parts of speech expose an optional memory aid", () => {
  const cases = [
    [{ word: "書く", reading: "かく", pos: "동사", rawPos: ["v5k"] }, "1그룹 · 5단동사"],
    [{ word: "食べる", reading: "たべる", pos: "동사", rawPos: ["v1"] }, "2그룹 · 1단동사"],
    [{ word: "する", reading: "する", pos: "동사", rawPos: ["vs-i"] }, "3그룹 · 불규칙동사"],
    [{ word: "高い", reading: "たかい", pos: "い형용사", rawPos: ["adj-i"] }, "い형용사"],
    [{ word: "静か", reading: "しずか", pos: "な형용사", rawPos: ["adj-na"] }, "な형용사"],
    [{ word: "学生", reading: "がくせい", pos: "명사", rawPos: ["n"] }, "명사"],
    [{ word: "ゆっくり", reading: "ゆっくり", pos: "부사", rawPos: ["adv"] }, "부사 · 기본적으로 불변"],
    [{ word: "確認", reading: "かくにん", pos: "명사·する동사", rawPos: ["n", "vs"] }, "명사＋する · 3그룹"],
  ];
  for (const [input, badge] of cases) {
    const guide = vocabularyUsageGuide(input);
    assert.equal(guide.version, 2);
    assert.equal(guide.memoryAid.badge, badge);
    assert(guide.memoryAid.rule.length > 15);
    assert(guide.memoryAid.examples.length >= 2);
  }
  assert.match(vocabularyUsageGuide(cases[0][0]).memoryAid.rule, /う・く・ぐ・す・つ・ぬ・ぶ・む・る/u);
});

test("noun, verb groups, and adjective tables include past negative forms", () => {
  const form = (input, label) => vocabularyUsageGuide(input).rows.find((item) => item.form === label)?.completed;
  assert.equal(form({ word: "学生", reading: "がくせい", pos: "명사", rawPos: ["n"] }, "과거 부정"), "学生ではなかった");
  assert.equal(form({ word: "書く", reading: "かく", pos: "동사", rawPos: ["v5k"] }, "과거 부정형"), "書かなかった");
  assert.equal(form({ word: "食べる", reading: "たべる", pos: "동사", rawPos: ["v1"] }, "과거 부정형"), "食べなかった");
  assert.equal(form({ word: "する", reading: "する", pos: "동사", rawPos: ["vs-i"] }, "과거 부정형"), "しなかった");
  assert.equal(form({ word: "静か", reading: "しずか", pos: "な형용사", rawPos: ["adj-na"] }, "과거 부정형"), "静かではなかった");
  assert.equal(form({ word: "高い", reading: "たかい", pos: "い형용사", rawPos: ["adj-i"] }, "과거 부정형"), "高くなかった");
});
