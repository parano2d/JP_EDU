import fs from "node:fs";
import zlib from "node:zlib";
import { toHiragana } from "./reading-aids.mjs";
import { normalizeVocabularyPos } from "./usage-guides.mjs";

function decodeXml(value = "") {
  return String(value)
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", "\"")
    .replaceAll("&apos;", "'")
    .replace(/&#(\d+);/gu, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/<[^>]+>/gu, "")
    .trim();
}

function values(xml, tag) {
  return [...String(xml).matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "gu"))]
    .map((match) => decodeXml(match[1]));
}

function blocks(xml, tag) {
  return [...String(xml).matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?</${tag}>`, "gu"))]
    .map((match) => match[0]);
}

function entityValues(xml, tag) {
  return [...String(xml).matchAll(new RegExp(`<${tag}>\\s*&([^;]+);\\s*</${tag}>`, "gu"))]
    .map((match) => match[1]);
}

function normalizedPoses(rawPos) {
  const positions = new Set();
  if (rawPos.some((tag) => ["vs", "vs-i", "vs-s"].includes(tag)) && rawPos.some((tag) => ["n", "n-adv", "n-t"].includes(tag))) positions.add("noun-suru");
  if (rawPos.some((tag) => /^(?:v[15]|v5|vk|vs-|vz)/u.test(tag))) positions.add("verb");
  if (rawPos.includes("adj-i")) positions.add("i-adjective");
  if (rawPos.includes("adj-na")) positions.add("na-adjective");
  if (rawPos.some((tag) => ["adv", "adv-to"].includes(tag))) positions.add("adverb");
  if (rawPos.some((tag) => ["n", "n-adv", "n-t", "pn", "num", "ctr"].includes(tag))) positions.add("noun");
  return positions;
}

function key(word, reading, pos) {
  return `${word}\u0000${toHiragana(reading)}\u0000${normalizeVocabularyPos(pos)}`;
}

function wordPosKey(word, pos) {
  return `${word}\u0000${normalizeVocabularyPos(pos)}`;
}

function mergeTags(index, entryKey, rawPos) {
  index.set(entryKey, [...new Set([...(index.get(entryKey) || []), ...rawPos])]);
}

export function buildJmdictMorphologyIndex(filePath) {
  const xml = zlib.gunzipSync(fs.readFileSync(filePath)).toString("utf8");
  const exact = new Map();
  const byWordPos = new Map();
  for (const entry of blocks(xml, "entry")) {
    const kanjiForms = blocks(entry, "k_ele").map((block) => values(block, "keb")[0]).filter(Boolean);
    const readings = blocks(entry, "r_ele").map((block) => ({
      reading: values(block, "reb")[0],
      restrictions: values(block, "re_restr"),
      noKanji: /<re_nokanji\s*\/>/u.test(block),
    })).filter((item) => item.reading);
    if (!readings.length) continue;
    const forms = [...new Set([...kanjiForms, ...readings.map((item) => item.reading)])];
    for (const sense of blocks(entry, "sense")) {
      const rawPos = [...new Set(entityValues(sense, "pos"))];
      const poses = normalizedPoses(rawPos);
      if (!poses.size) continue;
      const restrictedForms = values(sense, "stagk");
      const restrictedReadings = values(sense, "stagr");
      for (const form of forms) {
        const kanjiForm = kanjiForms.includes(form);
        if (restrictedForms.length && kanjiForm && !restrictedForms.includes(form)) continue;
        for (const reading of readings) {
          if (form !== reading.reading && !kanjiForm) continue;
          if (reading.noKanji && kanjiForm) continue;
          if (reading.restrictions.length && kanjiForm && !reading.restrictions.includes(form)) continue;
          if (restrictedReadings.length && !restrictedReadings.includes(reading.reading)) continue;
          for (const pos of poses) {
            const entryKey = key(form, reading.reading, pos);
            mergeTags(exact, entryKey, rawPos);
            mergeTags(byWordPos, wordPosKey(form, pos), rawPos);
          }
        }
      }
    }
  }
  return { exact, byWordPos };
}

export function lookupJmdictRawPos(index, word, reading, pos) {
  if (index instanceof Map) return index.get(key(word, reading, pos)) || [];
  return index.exact.get(key(word, reading, pos)) || index.byWordPos.get(wordPosKey(word, pos)) || [];
}
