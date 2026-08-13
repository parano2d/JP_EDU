import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { grammarExampleKorean } from "./n3-grammar.mjs";
import { toHiragana } from "./reading-aids.mjs";

const contentRoot = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(contentRoot, "generated", "full-curriculum-candidates.json");
const payload = JSON.parse(fs.readFileSync(source, "utf8"));

function moduleText(name, value, note) {
  return `// ${note}\nexport const ${name} = Object.freeze(${JSON.stringify(value, null, 2)});\n`;
}

function kunyomi(values) {
  const nativeReadings = values.filter((value) => !/[ァ-ヶ]/u.test(value));
  if (!nativeReadings.length) return "—";
  return nativeReadings.slice(0, 5).map((value) => value.replaceAll("-", "～").replace(/\.([^.]*)$/u, "（$1）")).join("・");
}

const vocabulary = {};
const meaningBySequence = new Map();
for (const [day, rows] of Object.entries(payload.days)) {
  vocabulary[day] = rows.map((item) => {
    meaningBySequence.set(item.sequence, item.meaningKorean);
    return [
      item.front,
      item.reading,
      item.meaningKorean,
      item.example.japanese,
      item.pos,
      item.example.ruby,
      grammarExampleKorean(item.example.ruby),
      item.example.translationKorean,
      item.tier,
    ];
  });
}

const kanji = {};
for (const [day, rows] of Object.entries(payload.kanjiDays)) {
  kanji[day] = rows.map((item) => [
    item.char,
    item.labelKorean,
    item.on.length ? item.on.slice(0, 4).map((value) => toHiragana(value).replaceAll("-", "～")).join("・") : "—",
    kunyomi(item.kun),
    item.coreWord,
    item.coreReading,
    meaningBySequence.get(item.coreSequence) || "문맥에서 확인",
  ]);
}

fs.writeFileSync(
  path.join(contentRoot, "n3-vocabulary-days11-100.mjs"),
  moduleText("n3VocabularyDays11To100", vocabulary, "Generated from the reviewed 100-day curriculum source. 40 items per day."),
  "utf8",
);
fs.writeFileSync(
  path.join(contentRoot, "n3-kanji-days11-100.mjs"),
  moduleText("n3KanjiDays11To100", kanji, "Generated from the reviewed 100-day curriculum source. 10 unique kanji per day."),
  "utf8",
);

console.log(JSON.stringify({
  vocabularyDays: Object.keys(vocabulary).length,
  vocabulary: Object.values(vocabulary).flat().length,
  kanjiDays: Object.keys(kanji).length,
  kanji: Object.values(kanji).flat().length,
}));
