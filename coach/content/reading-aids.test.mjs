import assert from "node:assert/strict";
import test from "node:test";
import { kanaToHangul, toHiragana, vocabularyReadingAids, wordRubyMarkup } from "./reading-aids.mjs";
import { seedCards } from "./week01-04.mjs";

test("katakana is normalized to hiragana", () => {
  assert.equal(toHiragana("コンピューター"), "こんぴゅーたー");
  assert.equal(toHiragana("バスてい"), "ばすてい");
});

test("Korean pronunciation aid handles long vowels, moraic n, and small tsu", () => {
  assert.deepEqual(vocabularyReadingAids("コンピューター"), {
    hiragana: "こんぴゅーたー",
    korean: "콘퓨타",
  });
  assert.equal(kanaToHangul("メッセージ"), "멧세지");
  assert.equal(kanaToHangul("インターネット"), "인타넷토");
});

test("ruby markup aligns kanji runs without swallowing okurigana", () => {
  assert.equal(wordRubyMarkup("出る", "デル"), "出[で]る");
  assert.equal(wordRubyMarkup("引っ越す", "ヒッコス"), "引[ひ]っ越[こ]す");
  assert.equal(wordRubyMarkup("ご飯", "ゴハン"), "ご飯[はん]");
  assert.equal(wordRubyMarkup("黄色い", "キイロイ"), "黄色[きいろ]い");
  assert.equal(wordRubyMarkup("大嫌い", "ダイキライ"), "大嫌[だいきら]い");
});

test("every seeded vocabulary card includes both reading aids", () => {
  const vocabulary = seedCards().filter((card) => card.deck === "vocabulary");
  assert(vocabulary.length > 0);
  for (const card of vocabulary) {
    assert.match(card.back, /^품사: .+\n히라가나 읽기: .+\n한국어식 발음: .+\n단어 요미가나: .+\n뜻:/);
  }
});

test("every seeded vocabulary example has clickable ruby data and Korean pronunciation", () => {
  const vocabulary = seedCards().filter((card) => card.deck === "vocabulary");
  for (const card of vocabulary) {
    const fields = Object.fromEntries(card.back.split("\n").map((line) => {
      const separator = line.indexOf(":");
      return [line.slice(0, separator), line.slice(separator + 1).trim()];
    }));
    assert.match(fields["예문 한글 발음"], /[가-힣]/u, `${card.id} Korean pronunciation`);
    if (/[一-龯々]/u.test(fields["예문"])) assert.match(fields["예문 요미가나"], /[一-龯々]+\[[^\]]+\]/u, `${card.id} ruby`);
  }
});

test("compound headword ruby separates readings by kanji when the source supports it", () => {
  const time = seedCards().find((card) => card.id === "vocab-w02-001");
  assert.match(time.back, /단어 요미가나: 時\[じ\]間\[かん\]/u);
  assert.match(time.back, /예문 요미가나: 時\[じ\]間\[かん\].*復\[ふく\]習\[しゅう\]/u);
});

test("fixed lexical readings override misleading tokenizer counter readings", () => {
  const danger = seedCards().find((card) => card.id === "vocab-w02-028");
  assert.match(danger.back, /예문 요미가나: 夜\[よる\]の一人\[ひとり\]歩\[ある\]きは危\[き\]険\[けん\]です。/u);
  assert.match(danger.back, /예문 한글 발음: 요루노히토리아루키하키켄데스/u);
  assert.doesNotMatch(danger.back, /一\[いち\]人\[にん\]/u);

  const vocabulary = seedCards().filter((card) => card.deck === "vocabulary");
  for (const card of vocabulary) {
    assert.doesNotMatch(card.back, /一\[いち\]人\[にん\]/u, `${card.id} 一人 reading`);
  }
});

test("every vocabulary example includes a reviewed Korean meaning", () => {
  const vocabulary = seedCards().filter((card) => card.deck === "vocabulary");
  assert.equal(vocabulary.length, 4000);
  for (const card of vocabulary) assert.match(card.back, /\n예문 뜻: \S/u, `${card.id} example meaning`);
});
