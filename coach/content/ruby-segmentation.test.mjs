import assert from "node:assert/strict";
import test from "node:test";

import { reviewedGrammarCards } from "./n3-grammar.mjs";
import { segmentRubyMarkup, segmentedWordRuby } from "./ruby-segmentation.mjs";

test("regular compounds use per-kanji ruby including common sound changes", () => {
  assert.equal(segmentRubyMarkup("学校[がっこう]"), "学[がっ]校[こう]");
  assert.equal(segmentRubyMarkup("日本[にっぽん]"), "日[にっ]本[ぽん]");
  assert.equal(segmentRubyMarkup("日本語[にほんご]"), "日[に]本[ほん]語[ご]");
  assert.equal(segmentRubyMarkup("切符[きっぷ]"), "切[きっ]符[ぷ]");
  assert.equal(segmentRubyMarkup("時々[ときどき]"), "時[とき]々[どき]");
  assert.equal(segmentRubyMarkup("友達[ともだち]"), "友[とも]達[だち]");
  assert.equal(segmentedWordRuby("復習", "ふくしゅう"), "復[ふく]習[しゅう]");
});

test("jukujikun remains group ruby because the reading does not map per kanji", () => {
  assert.equal(segmentRubyMarkup("明日[あした]"), "明日[あした]");
  assert.equal(segmentRubyMarkup("今日[きょう]"), "今日[きょう]");
  assert.equal(segmentRubyMarkup("大人[おとな]"), "大人[おとな]");
  assert.equal(segmentRubyMarkup("一人[ひとり]"), "一人[ひとり]");
});

test("grammar examples use the same ruby distinction", () => {
  const first = reviewedGrammarCards.find((card) => card.id === "grammar-w01-001");
  const day13 = reviewedGrammarCards.find((card) => card.id === "grammar-foundation-025");
  assert.match(first.exampleRuby, /友\[とも\]達\[だち\].*会\[かい\]社\[しゃ\]員\[いん\]/u);
  assert.match(day13.exampleRuby, /明日\[あした\]/u);
});
