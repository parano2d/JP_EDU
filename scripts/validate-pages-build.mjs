import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalogPath = path.join(projectRoot, "dist-pages", "generated", "catalog.json.gz");
const indexPath = path.join(projectRoot, "dist-pages", "index.html");

assert.ok(fs.existsSync(catalogPath), "Compressed Pages catalog is missing");
assert.ok(fs.existsSync(indexPath), "Pages index is missing");

const catalog = JSON.parse(gunzipSync(fs.readFileSync(catalogPath)).toString("utf8"));
assert.equal(catalog.version, 1, "Unexpected catalog version");
assert.equal(catalog.cards.length, 5_180, "The complete 100-day catalog must be present");
assert.equal(new Set(catalog.cards.map((card) => card.id)).size, catalog.cards.length, "Card ids must be unique");
assert.ok(catalog.cards.every((card) => card.front && card.back && card.teaching && Object.keys(card.tests || {}).length), "Every card needs teaching and test content");
assert.ok(catalog.cards.some((card) => card.deck === "vocabulary" && card.tests.reading && card.tests.meaning && card.tests.form), "Vocabulary facets are missing");

const html = fs.readFileSync(indexPath, "utf8");
assert.match(html, /\/JP_EDU\/assets\//u, "Built asset paths must include the GitHub Pages repository base");
assert.ok(fs.statSync(catalogPath).size < 5 * 1024 * 1024, "Compressed catalog exceeds the 5 MB transfer budget");

console.log(`GitHub Pages build verified: ${catalog.cards.length} cards, ${(fs.statSync(catalogPath).size / 1024 / 1024).toFixed(1)} MB`);
