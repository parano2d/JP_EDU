import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const draftPath = path.join(root, "generated", "example-meanings-days01-10-draft.json");
const correctionsPath = path.join(root, "generated", "example-meaning-corrections-days01-10.json");
const outputPath = path.join(root, "reviewed-example-meanings.mjs");

const drafts = JSON.parse(fs.readFileSync(draftPath, "utf8"));
const corrections = JSON.parse(fs.readFileSync(correctionsPath, "utf8"));
const expectedDays = new Set([1, 3, 4, 5, 6, 7, 8, 9, 10]);

if (drafts.length !== 360) throw new Error(`expected 360 reviewed rows, got ${drafts.length}`);
if (new Set(drafts.map((row) => row.id)).size !== drafts.length) throw new Error("duplicate vocabulary IDs in draft");
if (drafts.some((row) => !expectedDays.has(Number(row.day)))) throw new Error("unexpected day in reviewed draft");
if (Object.keys(corrections).some((id) => !drafts.some((row) => row.id === id))) throw new Error("correction ID is not present in draft");

function finishSentence(value) {
  const normalized = String(value).trim().replace(/\s+/gu, " ");
  return /[.!?。！？]$/u.test(normalized) ? normalized : `${normalized}.`;
}

const entries = Object.fromEntries(drafts.map((row) => {
  const translation = finishSentence(corrections[row.id] || row.korean);
  if (!/[가-힣]/u.test(translation)) throw new Error(`${row.id}: Korean translation missing`);
  if (/[ぁ-んァ-ヶ一-龯々]/u.test(translation)) throw new Error(`${row.id}: Japanese script remains in Korean translation`);
  return [row.id, translation];
}));

const lines = [
  "// Korean translations for the manually reviewed day 1 and day 3-10 examples.",
  "// Regenerate with: node coach/content/build-reviewed-example-meanings.mjs",
  "export const reviewedVocabularyExampleMeanings = Object.freeze({",
  ...Object.entries(entries).map(([id, meaning]) => `  ${JSON.stringify(id)}: ${JSON.stringify(meaning)},`),
  "});",
  "",
];
fs.writeFileSync(outputPath, lines.join("\n"), "utf8");
console.log(JSON.stringify({ outputPath, rows: Object.keys(entries).length, corrections: Object.keys(corrections).length }));
