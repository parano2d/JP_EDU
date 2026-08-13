import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

import { toHiragana, wordRubyMarkup } from "./reading-aids.mjs";
import { indivisibleRubyKeys } from "./lexical-ruby-overrides.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const kanjidicPath = path.join(root, "vendor", "kanjidic2.xml.gz");

function decodeXml(value = "") {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'");
}

function readingCandidates() {
  const xml = zlib.gunzipSync(fs.readFileSync(kanjidicPath)).toString("utf8");
  const result = new Map();
  for (const blockMatch of xml.matchAll(/<character>([\s\S]*?)<\/character>/gu)) {
    const block = blockMatch[1];
    const literal = decodeXml(block.match(/<literal>([^<]+)<\/literal>/u)?.[1] || "");
    if (!literal) continue;
    const candidates = new Set();
    for (const readingMatch of block.matchAll(/<reading([^>]*)>([^<]+)<\/reading>/gu)) {
      if (!/r_type="ja_(?:on|kun)"/u.test(readingMatch[1])) continue;
      const raw = toHiragana(decodeXml(readingMatch[2])).replaceAll("-", "");
      if (!raw) continue;
      candidates.add(raw.replaceAll(".", ""));
      if (raw.includes(".")) candidates.add(raw.slice(0, raw.indexOf(".")));
    }
    result.set(literal, [...candidates].filter(Boolean));
  }
  return result;
}

const voicedInitials = Object.freeze({
  か: "が", き: "ぎ", く: "ぐ", け: "げ", こ: "ご",
  さ: "ざ", し: "じ", す: "ず", せ: "ぜ", そ: "ぞ",
  た: "だ", ち: "ぢ", つ: "づ", て: "で", と: "ど",
  は: "ば", ひ: "び", ふ: "ぶ", へ: "べ", ほ: "ぼ",
});

const halfVoicedInitials = Object.freeze({
  は: "ぱ", ひ: "ぴ", ふ: "ぷ", へ: "ぺ", ほ: "ぽ",
});

function readingVariants(value) {
  const variants = new Set([value]);
  const first = value[0] || "";
  if (voicedInitials[first]) variants.add(voicedInitials[first] + value.slice(1));
  if (halfVoicedInitials[first]) variants.add(halfVoicedInitials[first] + value.slice(1));
  for (const candidate of [...variants]) {
    if (/[きくちつ]$/u.test(candidate)) variants.add(candidate.slice(0, -1) + "っ");
    if (/[きくちつ]$/u.test(candidate)) variants.add(candidate.slice(0, -1));
    if (!candidate.endsWith("っ") && [...candidate].length <= 2) variants.add(candidate + "っ");
  }
  return [...variants];
}

const candidatesByKanji = readingCandidates();

export function splitKanjiReading(run, reading) {
  const characters = [...String(run)];
  const normalizedReading = toHiragana(reading);
  if (characters.length === 1) return [normalizedReading];

  function visit(index, cursor) {
    if (index === characters.length) return cursor === normalizedReading.length ? [] : null;
    const sourceCharacter = characters[index] === "々" && index > 0 ? characters[index - 1] : characters[index];
    const variants = (candidatesByKanji.get(sourceCharacter) || []).flatMap(readingVariants);
    for (const candidate of variants.sort((left, right) => right.length - left.length)) {
      if (!normalizedReading.startsWith(candidate, cursor)) continue;
      const tail = visit(index + 1, cursor + candidate.length);
      if (tail) return [candidate, ...tail];
    }
    return null;
  }

  return visit(0, 0);
}

export function segmentRubyMarkup(value = "") {
  return String(value).replace(/([一-龯々]+)\[([^\]]+)\]/gu, (whole, run, reading) => {
    if (indivisibleRubyKeys.has(`${run}\u0000${toHiragana(reading)}`)) return whole;
    const pieces = splitKanjiReading(run, reading);
    if (!pieces) return whole;
    return [...run].map((character, index) => character + "[" + pieces[index] + "]").join("");
  });
}

export function segmentedWordRuby(surface = "", reading = "") {
  return segmentRubyMarkup(wordRubyMarkup(surface, reading));
}
