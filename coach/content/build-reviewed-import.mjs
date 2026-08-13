import fs from "node:fs";
import path from "node:path";
import { seedCards } from "./week01-04.mjs";

const fromDay = Number(process.argv[2]);
const toDay = Number(process.argv[3]);
const output = process.argv[4];
const selectedDecks = new Set((process.argv[5] || "vocabulary,kanji,grammar").split(",").map((value) => value.trim()).filter(Boolean));

if (!Number.isInteger(fromDay) || !Number.isInteger(toDay) || fromDay < 1 || toDay < fromDay || !output) {
  throw new Error("Usage: node build-reviewed-import.mjs FROM_DAY TO_DAY OUTPUT.json [vocabulary,kanji,grammar]");
}

const dayTags = new Set(Array.from({ length: toDay - fromDay + 1 }, (_, index) => `day${String(fromDay + index).padStart(3, "0")}`));
const cards = seedCards().filter((card) => card.tags.some((tag) => dayTags.has(tag)) && selectedDecks.has(card.deck));
const counts = Object.fromEntries(["vocabulary", "kanji", "grammar"].map((deck) => [deck, cards.filter((card) => card.deck === deck).length]));

const resolved = path.resolve(output);
fs.mkdirSync(path.dirname(resolved), { recursive: true });
fs.writeFileSync(resolved, `${JSON.stringify(cards, null, 2)}\n`, "utf8");
console.log(JSON.stringify({ ok: true, fromDay, toDay, output: resolved, count: cards.length, counts }, null, 2));
