import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import kuromoji from "kuromoji";
import { n3Kanji } from "./n3-kanji.mjs";
import { n3Vocabulary } from "./n3-vocabulary.mjs";
import { toHiragana, wordRubyMarkup } from "./reading-aids.mjs";

const contentRoot = path.dirname(fileURLToPath(import.meta.url));
const vendorRoot = path.join(contentRoot, "vendor");
const generatedRoot = path.join(contentRoot, "generated");
const TARGET_FROM_DAY = 11;
const TARGET_TO_DAY = 100;
const TARGET_VOCABULARY = (TARGET_TO_DAY - TARGET_FROM_DAY + 1) * 40;
const TARGET_KANJI = (TARGET_TO_DAY - TARGET_FROM_DAY + 1) * 10;
const quota = Object.freeze({ noun: 16, verb: 12, adjective: 4, adverb: 4, "noun-suru": 4 });
const blockedTerms = new Set([
  // Obsolete institutions/technology and low-value interjections should not
  // consume one of the fixed 4,000 learner slots.
  "総理府", "郵政省", "電算機", "マイコン", "ワークステーション", "フロッピー",
  "フロッピーディスク", "ワープロ", "インバーター", "フリップフロップ", "パージ",
  "にゃー", "ガシガシ", "グダグダ",
]);
const nicheFields = new Set(["mil", "baseb", "mahj", "shogi", "cards", "horse", "sumo", "relig"]);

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
  return [...String(xml).matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "gu"))].map((match) => decodeXml(match[1]));
}

function blocks(xml, tag) {
  return [...String(xml).matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?</${tag}>`, "gu"))].map((match) => match[0]);
}

function entityValues(xml, tag) {
  return [...String(xml).matchAll(new RegExp(`<${tag}>\\s*&([^;]+);\\s*</${tag}>`, "gu"))].map((match) => match[1]);
}

function priorityRank(tags = []) {
  let best = Number.POSITIVE_INFINITY;
  for (const tag of tags) {
    const nf = /^nf(\d{2})$/u.exec(tag);
    if (nf) best = Math.min(best, Number(nf[1]) * 500);
    if (["spec1", "ichi1", "gai1"].includes(tag)) best = Math.min(best, 8_000);
    if (tag === "news1") best = Math.min(best, 12_000);
    if (["spec2", "ichi2", "gai2"].includes(tag)) best = Math.min(best, 28_000);
    if (tag === "news2") best = Math.min(best, 24_000);
  }
  return best;
}

function parseBccwj() {
  const file = path.join(vendorRoot, "bccwj", "BCCWJ_frequencylist_suw_ver1_0.tsv");
  const lines = fs.readFileSync(file, "utf8").replace(/^\uFEFF/u, "").split(/\r?\n/u);
  const header = lines.shift().split("\t");
  const indices = Object.fromEntries(header.map((name, index) => [name, index]));
  const map = new Map();
  for (const line of lines) {
    if (!line) continue;
    const cells = line.split("\t");
    const lemma = cells[indices.lemma];
    const reading = toHiragana(cells[indices.lForm] || "");
    const rank = Number(cells[indices.rank]);
    const pos = cells[indices.pos] || "";
    if (!lemma || !Number.isFinite(rank)) continue;
    const entry = map.get(lemma) || { rank, readings: new Set(), readingRanks: new Map(), pos: new Set(), groups: new Set() };
    entry.rank = Math.min(entry.rank, rank);
    if (reading) {
      entry.readings.add(reading);
      entry.readingRanks.set(reading, Math.min(entry.readingRanks.get(reading) ?? Number.POSITIVE_INFINITY, rank));
    }
    if (pos) entry.pos.add(pos);
    if (/^名詞/u.test(pos)) {
      entry.groups.add("noun");
      entry.groups.add("noun-suru");
    }
    if (/^動詞/u.test(pos)) entry.groups.add("verb");
    if (/^(形容詞|形状詞)/u.test(pos)) entry.groups.add("adjective");
    if (/^副詞/u.test(pos)) entry.groups.add("adverb");
    map.set(lemma, entry);
  }
  return map;
}

function parseKanjidic() {
  const file = path.join(vendorRoot, "kanjidic2.xml.gz");
  const xml = zlib.gunzipSync(fs.readFileSync(file)).toString("utf8");
  const map = new Map();
  for (const block of blocks(xml, "character")) {
    const literal = values(block, "literal")[0];
    if (!literal) continue;
    const grade = Number(values(block, "grade")[0] || 99);
    const frequency = Number(values(block, "freq")[0] || 99_999);
    const readings = [...block.matchAll(/<reading(?:\s+r_type="([^"]+)")?[^>]*>([^<]+)<\/reading>/gu)]
      .map((match) => ({ type: match[1] || "", value: decodeXml(match[2]) }));
    const meanings = [...block.matchAll(/<meaning(?!\s+m_lang=)[^>]*>([^<]+)<\/meaning>/gu)].map((match) => decodeXml(match[1]));
    map.set(literal, {
      char: literal,
      grade,
      frequency,
      on: readings.filter((item) => item.type === "ja_on").map((item) => item.value),
      kun: readings.filter((item) => item.type === "ja_kun").map((item) => item.value),
      korean: readings.filter((item) => item.type === "korean_h").map((item) => item.value),
      meanings,
    });
  }
  return map;
}

function normalizePos(pos, misc) {
  if (misc.some((tag) => ["arch", "obs", "obsc", "rare", "vulg", "X", "dated", "hist"].includes(tag))) return null;
  if (pos.some((tag) => ["vs", "vs-i", "vs-s"].includes(tag)) && pos.some((tag) => ["n", "n-adv", "n-t"].includes(tag))) return "noun-suru";
  if (pos.some((tag) => /^(v[15]|v5|vk|vs-|vz)/u.test(tag))) return "verb";
  if (pos.includes("adj-i")) return "i-adjective";
  if (pos.includes("adj-na")) return "na-adjective";
  if (pos.some((tag) => ["adv", "adv-to"].includes(tag))) return "adverb";
  if (pos.some((tag) => ["n", "n-adv", "n-t", "pn", "num", "ctr"].includes(tag))) return "noun";
  return null;
}

function quotaGroup(pos) {
  return pos === "i-adjective" || pos === "na-adjective" ? "adjective" : pos;
}

function candidateTier(day) {
  if (day <= 30) return "foundation";
  if (day <= 75) return "n3-core";
  if (day <= 90) return "n2-bridge";
  return "practical";
}

function parseCsvLine(line) {
  const cells = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === "\"" && quoted && line[index + 1] === "\"") {
      value += "\"";
      index++;
    } else if (char === "\"") quoted = !quoted;
    else if (char === "," && !quoted) {
      cells.push(value);
      value = "";
    } else value += char;
  }
  cells.push(value);
  return cells;
}

function parseJlptLevels() {
  const root = path.join(vendorRoot, "open-anki-jlpt-decks", "src");
  const exact = new Map();
  for (const level of [5, 4, 3, 2, 1]) {
    const lines = fs.readFileSync(path.join(root, `n${level}.csv`), "utf8").replace(/^\uFEFF/u, "").split(/\r?\n/u).slice(1);
    for (const line of lines) {
      if (!line) continue;
      const [front, reading, meaning] = parseCsvLine(line);
      if (!front || !reading) continue;
      const normalizedReading = toHiragana(reading);
      const key = `${front}\u0000${normalizedReading}`;
      const current = exact.get(key);
      if (!current || level > current.level) exact.set(key, { level, meaning: meaning || current?.meaning || "" });
    }
  }
  return { exact };
}

function parseJmdict(bccwj, jlpt) {
  const file = path.join(vendorRoot, "JMdict.gz");
  const xml = zlib.gunzipSync(fs.readFileSync(file)).toString("utf8");
  const candidates = [];
  const allowedText = /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}々〆ヶー・]+$/u;
  for (const entry of blocks(xml, "entry")) {
    if (entityValues(entry, "pos").includes("n-pr")) continue;
    const kElements = blocks(entry, "k_ele").map((block) => ({
      form: values(block, "keb")[0],
      priority: values(block, "ke_pri"),
      info: entityValues(block, "ke_inf"),
    })).filter((item) => item.form && !item.info.some((tag) => ["iK", "oK", "io", "ateji"].includes(tag)));
    const rElements = blocks(entry, "r_ele").map((block) => ({
      reading: values(block, "reb")[0],
      restrictions: values(block, "re_restr"),
      priority: values(block, "re_pri"),
      noKanji: /<re_nokanji\s*\/>/u.test(block),
    })).filter((item) => item.reading);
    if (!rElements.length) continue;
    const forms = kElements.length ? kElements : rElements.map((item) => ({ form: item.reading, priority: item.priority, info: [] }));
    const form = forms
      .filter((item) => allowedText.test(item.form) && [...item.form].length <= 12)
      .sort((a, b) => {
        const aCorpus = bccwj.get(a.form)?.rank ?? Number.POSITIVE_INFINITY;
        const bCorpus = bccwj.get(b.form)?.rank ?? Number.POSITIVE_INFINITY;
        return Math.min(aCorpus, priorityRank(a.priority)) - Math.min(bCorpus, priorityRank(b.priority));
      })[0];
    if (!form) continue;
    const reading = rElements
      .filter((item) => (!item.restrictions.length || item.restrictions.includes(form.form)) && (!item.noKanji || !kElements.length))
      .sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority))[0] || rElements[0];
    const senses = blocks(entry, "sense");
    let selectedSense = null;
    for (const sense of senses) {
      const stagk = values(sense, "stagk");
      const stagr = values(sense, "stagr");
      if (stagk.length && !stagk.includes(form.form)) continue;
      if (stagr.length && !stagr.includes(reading.reading)) continue;
      const pos = entityValues(sense, "pos");
      const misc = entityValues(sense, "misc");
      const normalized = normalizePos(pos, misc);
      const glosses = [...sense.matchAll(/<gloss(?![^>]*xml:lang)[^>]*>([\s\S]*?)<\/gloss>/gu)].map((match) => decodeXml(match[1])).filter(Boolean);
      if (normalized && glosses.length) {
        selectedSense = { pos: normalized, rawPos: pos, misc, glosses, fields: entityValues(sense, "field") };
        break;
      }
    }
    if (!selectedSense) continue;
    const group = quotaGroup(selectedSense.pos);
    const formBcc = bccwj.get(form.form);
    const readingBcc = bccwj.get(reading.reading);
    let modernFront = form.form;
    if (selectedSense.misc.includes("uk") || !/[一-龯々]/u.test(form.form)) modernFront = reading.reading;
    if (!allowedText.test(modernFront) || [...modernFront].length > 12) continue;
    if (blockedTerms.has(modernFront)) continue;
    if ([...modernFront].length === 1 && /^[ぁ-んァ-ヶー]$/u.test(modernFront)) continue;
    if ([...modernFront].length === 1 && /^\p{Script=Han}$/u.test(modernFront)) continue;
    if ([...modernFront].length > 7 && /^[一-龯々]+$/u.test(modernFront)) continue;
    if ([...modernFront].length > 1 && /^[一二三四五六七八九十百千万億兆零〇]+$/u.test(modernFront)) continue;
    const bcc = bccwj.get(modernFront);
    const normalizedReading = toHiragana(reading.reading);
    const corpusRank = bcc?.groups.has(group)
      ? (bcc.readingRanks.get(normalizedReading) ?? bcc.rank + 2_000)
      : Number.POSITIVE_INFINITY;
    const compatibleRank = Math.min(priorityRank([...form.priority, ...reading.priority]), corpusRank);
    if (!Number.isFinite(compatibleRank) || compatibleRank > 70_000) continue;
    const cleanGlosses = selectedSense.glosses
      .map((gloss) => gloss.replace(/\([^)]*\)/gu, "").replace(/^to\s+/u, "").trim())
      .filter((gloss) => gloss && gloss.length <= 80)
      .slice(0, 3);
    if (!cleanGlosses.length) continue;
    const jlptMatch = jlpt.exact.get(`${modernFront}\u0000${normalizedReading}`) || null;
    candidates.push({
      sequence: Number(values(entry, "ent_seq")[0]),
      front: modernFront,
      reading: reading.reading,
      pos: selectedSense.pos,
      group,
      meaningEnglish: jlptMatch?.meaning || cleanGlosses.join(", "),
      glosses: jlptMatch?.meaning ? [jlptMatch.meaning] : cleanGlosses,
      rank: compatibleRank,
      bccwjRank: Number.isFinite(corpusRank) ? corpusRank : null,
      priority: [...new Set([...form.priority, ...reading.priority])],
      fields: selectedSense.fields,
      jlptLevel: jlptMatch?.level || null,
    });
  }
  return candidates;
}

function existingKeys() {
  const words = new Set();
  const kanji = new Set();
  // Only the hand-reviewed baseline (days 1-10) is excluded.  Importing this
  // generator after days 11-100 have been built must remain idempotent rather
  // than generating a second, entirely different 3,600-word curriculum.
  for (const [day, rows] of Object.entries(n3Vocabulary)) {
    if (Number(day) >= TARGET_FROM_DAY) continue;
    for (const [front] of rows) words.add(front);
  }
  for (const [day, rows] of Object.entries(n3Kanji)) {
    if (Number(day) >= TARGET_FROM_DAY) continue;
    for (const [char] of rows) kanji.add(char);
  }
  return { words, kanji };
}

function candidateKanji(candidate, kanjidic, usedKanji) {
  return [...new Set([...candidate.front].filter((char) => {
    const info = kanjidic.get(char);
    return info && info.grade <= 8 && info.frequency <= 3_000 && !usedKanji.has(char);
  }))].sort((a, b) => kanjidic.get(a).frequency - kanjidic.get(b).frequency);
}

function practicalBoost(candidate, day) {
  if (day < 91) return 0;
  const tags = new Set(candidate.fields);
  const modern = /[ァ-ヶー]/u.test(candidate.front);
  const practicalGloss = /(computer|software|data|message|communication|work|business|office|internet|application|system|device|file|screen|account|schedule|meeting|email|network|server|digital|phone|chat|travel|hotel|payment|health)/iu.test(candidate.meaningEnglish);
  return (tags.has("comp") || tags.has("bus") ? 24_000 : 0) + (practicalGloss ? 14_000 : 0) + (modern ? 5_000 : 0);
}

function nichePenalty(candidate) {
  return candidate.fields.some((field) => nicheFields.has(field)) ? 35_000 : 0;
}

function curriculumScore(candidate, day) {
  let levelPenalty = 0;
  if (day <= 30) {
    if (![5, 4].includes(candidate.jlptLevel)) levelPenalty = candidate.jlptLevel === 3 ? 18_000 : 45_000;
  } else if (day <= 75) {
    if (candidate.jlptLevel !== 3) levelPenalty = [5, 4].includes(candidate.jlptLevel) ? 22_000 : candidate.jlptLevel === 2 ? 45_000 : candidate.jlptLevel === 1 ? 55_000 : 28_000;
  } else if (day <= 90) {
    if (candidate.jlptLevel !== 2) levelPenalty = candidate.jlptLevel === 3 ? 12_000 : [5, 4].includes(candidate.jlptLevel) ? 30_000 : candidate.jlptLevel === 1 ? 24_000 : 28_000;
  } else {
    if (candidate.jlptLevel === 2) levelPenalty = 0;
    else if (candidate.jlptLevel === 3) levelPenalty = 4_000;
    else if (candidate.jlptLevel === 1) levelPenalty = 8_000;
    else if (!candidate.jlptLevel) levelPenalty = 18_000;
    else levelPenalty = 12_000;
  }
  return candidate.rank + levelPenalty + nichePenalty(candidate) - practicalBoost(candidate, day);
}

function selectCurriculum(candidates, kanjidic) {
  const { words: existingWords, kanji: usedKanji } = existingKeys();
  const deduped = [];
  const seen = new Set(existingWords);
  for (const candidate of candidates.sort((a, b) => {
    const aScore = a.rank + (a.jlptLevel ? 0 : 80_000);
    const bScore = b.rank + (b.jlptLevel ? 0 : 80_000);
    return aScore - bScore || a.front.localeCompare(b.front, "ja");
  })) {
    const key = candidate.front;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(candidate);
  }
  const selectedIds = new Set();
  const days = {};
  const kanjiDays = {};
  for (let day = TARGET_FROM_DAY; day <= TARGET_TO_DAY; day++) {
    const remaining = { ...quota };
    const chosen = [];
    const targetKanji = [];
    while (targetKanji.length < 10) {
      let best = null;
      let bestNew = [];
      let bestScore = Number.POSITIVE_INFINITY;
      for (const candidate of deduped) {
        if (selectedIds.has(candidate.sequence) || remaining[candidate.group] <= 0) continue;
        const fresh = candidateKanji(candidate, kanjidic, usedKanji);
        if (!fresh.length) continue;
        const useful = fresh.slice(0, Math.min(2, 10 - targetKanji.length));
        const score = curriculumScore(candidate, day) + kanjidic.get(useful[0]).frequency * 3 - useful.length * 300;
        if (score < bestScore) {
          best = candidate;
          bestNew = useful;
          bestScore = score;
        }
      }
      if (!best) throw new Error(`day ${day}: unable to link ten new kanji`);
      selectedIds.add(best.sequence);
      chosen.push(best);
      remaining[best.group]--;
      for (const char of bestNew) {
        if (targetKanji.length >= 10) break;
        usedKanji.add(char);
        targetKanji.push(char);
      }
    }
    for (const [group, count] of Object.entries(remaining)) {
      for (let index = 0; index < count; index++) {
        const best = deduped
          .filter((candidate) => !selectedIds.has(candidate.sequence) && candidate.group === group)
          .sort((a, b) => curriculumScore(a, day) - curriculumScore(b, day))[0];
        if (!best) throw new Error(`day ${day}: insufficient ${group} candidates`);
        selectedIds.add(best.sequence);
        chosen.push(best);
      }
    }
    const byGroup = Object.fromEntries(Object.keys(quota).map((group) => [group, chosen.filter((item) => item.group === group)]));
    const ordered = [];
    for (let block = 0; block < 4; block++) {
      ordered.push(...byGroup.noun.splice(0, 4));
      ordered.push(...byGroup.verb.splice(0, 3));
      ordered.push(...byGroup.adjective.splice(0, 1));
      ordered.push(...byGroup.adverb.splice(0, 1));
      ordered.push(...byGroup["noun-suru"].splice(0, 1));
    }
    for (const item of ordered) item.tier = candidateTier(day);
    days[day] = ordered;
    kanjiDays[day] = targetKanji.map((char) => {
      const core = ordered.filter((item) => item.front.includes(char)).sort((a, b) => a.rank - b.rank)[0];
      if (!core) throw new Error(`day ${day}: ${char} has no linked vocabulary`);
      return { ...kanjidic.get(char), coreSequence: core.sequence, coreWord: core.front, coreReading: core.reading };
    });
  }
  const flat = Object.values(days).flat();
  if (flat.length !== TARGET_VOCABULARY) throw new Error(`expected ${TARGET_VOCABULARY} vocabulary, got ${flat.length}`);
  if (Object.values(kanjiDays).flat().length !== TARGET_KANJI) throw new Error(`expected ${TARGET_KANJI} kanji`);
  return { days, kanjiDays };
}

function buildTokenizer() {
  return new Promise((resolve, reject) => {
    kuromoji.builder({ dicPath: path.join(contentRoot, "../../node_modules/kuromoji/dict") }).build((error, tokenizer) => {
      if (error) reject(error);
      else resolve(tokenizer);
    });
  });
}

function tokenRuby(tokens) {
  return tokens.map((token) => {
    const surface = token.surface_form;
    if (!/[一-龯々]/u.test(surface) || !token.reading || token.reading === "*") return surface;
    return wordRubyMarkup(surface, token.reading);
  }).join("");
}

async function addExamples(days) {
  const selected = Object.values(days).flat();
  const byFront = new Map(selected.map((item) => [item.front, item]));
  const tokenizer = await buildTokenizer();
  const directJa = fs.readFileSync(path.join(vendorRoot, "tatoeba-ja-ko", "Tatoeba.ja-ko.ja"), "utf8").split(/\r?\n/u);
  const directKo = fs.readFileSync(path.join(vendorRoot, "tatoeba-ja-ko", "Tatoeba.ja-ko.ko"), "utf8").split(/\r?\n/u);
  const english = fs.readFileSync(path.join(vendorRoot, "tatoeba-en-ja", "Tatoeba.en-ja.en"), "utf8").split(/\r?\n/u);
  const japanese = fs.readFileSync(path.join(vendorRoot, "tatoeba-en-ja", "Tatoeba.en-ja.ja"), "utf8").split(/\r?\n/u);
  function consider(ja, translated, language, sourceOrder) {
    const cleanJa = String(ja || "").trim();
    const cleanTranslation = String(translated || "").trim();
    const length = [...cleanJa].length;
    if (!cleanJa || !cleanTranslation || length < 6 || length > 42 || /[\[\]{}<>A-Za-zＡ-Ｚａ-ｚ0-9０-９]/u.test(cleanJa)) return;
    // Tatoeba is broad rather than learner-curated.  Remove fragments and
    // needlessly hostile/rude examples before ranking the remaining sentence.
    if (/(?:死にたい|殺して|くたばれ|馬鹿|ばか|アホ|くそ|セックス|あいつ|こいつ|お前|てめえ|いづれ|トム|スミス|メアリー|ジョン)/u.test(cleanJa)) return;
    const tokens = tokenizer.tokenize(cleanJa);
    const matched = new Set();
    for (const token of tokens) {
      if (byFront.has(token.surface_form)) matched.add(token.surface_form);
      if (token.basic_form && token.basic_form !== "*" && byFront.has(token.basic_form)) {
        const item = byFront.get(token.basic_form);
        if (["verb", "adjective"].includes(item.group)) {
          const stem = [...item.front].slice(0, -1).join("");
          // Short one-kanji stems are too ambiguous in unsegmented Japanese
          // (e.g. 行って can be 行く, not 行う; 利き can be a noun, not 利く).
          if ([...stem].length >= 2 && token.surface_form.startsWith(stem)) matched.add(item.front);
        } else {
          matched.add(item.front);
        }
      }
    }
    const ruby = tokenRuby(tokens);
    for (const front of matched) {
      const item = byFront.get(front);
      const polite = /(?:です|ます|でした|ません|ください|ましょう|でしょう|ですか|ますか)[。？！!?]?$/u.test(cleanJa);
      const colloquialPenalty = /(?:俺|あんた|じゃねえ|だろうな|だぜ|だぞ|だよな)/u.test(cleanJa) ? 45 : 0;
      const fragmentPenalty = /[「」『』]/u.test(cleanJa) ? 12 : 0;
      const lengthPenalty = Math.abs(length - 20) * 2;
      // A verified Korean alignment is valuable, but not enough to force an
      // unnatural six-character fragment over a clear learner sentence.
      const score = sourceOrder * 70 + lengthPenalty + colloquialPenalty + fragmentPenalty - (polite ? 24 : 0);
      if (!item.example || score < item.example.score) item.example = { japanese: cleanJa, ruby, translation: cleanTranslation, language, score };
    }
  }
  for (let index = 0; index < Math.min(directJa.length, directKo.length); index++) consider(directJa[index], directKo[index], "ko", 0);
  for (let index = 0; index < Math.min(japanese.length, english.length); index++) consider(japanese[index], english[index], "en", 1);
  for (const item of selected) {
    if (!item.example) {
      const japaneseText = item.group === "noun"
        ? `${item.front}について辞書で調べました。`
        : `「${item.front}」という言葉の使い方を確認しました。`;
      item.example = {
        japanese: japaneseText,
        ruby: tokenRuby(tokenizer.tokenize(japaneseText)),
        translation: `I checked how to use the word “${item.front}”.`,
        language: "en",
        score: 99_999,
      };
      item.exampleFallback = true;
    }
  }
}

async function main() {
  fs.mkdirSync(generatedRoot, { recursive: true });
  const bccwj = parseBccwj();
  const jlpt = parseJlptLevels();
  const kanjidic = parseKanjidic();
  const candidates = parseJmdict(bccwj, jlpt);
  const curriculum = selectCurriculum(candidates, kanjidic);
  await addExamples(curriculum.days);
  const payload = {
    generatedAt: new Date().toISOString(),
    sourceVersions: {
      jmdict: "EDRDG daily JMdict snapshot",
      kanjidic2: "EDRDG KANJIDIC2 snapshot",
      bccwj: "BCCWJ frequency list v1.0",
      tatoeba: "OPUS Tatoeba v2023-04-12",
    },
    totals: { vocabulary: TARGET_VOCABULARY, kanji: TARGET_KANJI, candidates: candidates.length },
    ...curriculum,
  };
  const output = path.join(generatedRoot, "full-curriculum-candidates.json");
  fs.writeFileSync(output, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  const flat = Object.values(curriculum.days).flat();
  console.log(JSON.stringify({
    output,
    candidates: candidates.length,
    vocabulary: flat.length,
    kanji: Object.values(curriculum.kanjiDays).flat().length,
    examples: {
      korean: flat.filter((item) => item.example.language === "ko").length,
      english: flat.filter((item) => item.example.language === "en" && !item.exampleFallback).length,
      fallback: flat.filter((item) => item.exampleFallback).length,
    },
    rank: { first: flat[0].rank, last: flat.at(-1).rank, maximum: Math.max(...flat.map((item) => item.rank)) },
  }, null, 2));
}

await main();
