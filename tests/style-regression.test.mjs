import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const css = fs.readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("grammar example kana inherits the same body size as kanji", () => {
  assert.doesNotMatch(
    css,
    /\.grammar-example-grid\s+span\s*\{/u,
    "example label styling must not shrink every span inside the Japanese sentence",
  );
  assert.match(
    css,
    /\.grammar-example-japanese>span\s*\{[^}]*font:inherit;/u,
    "plain kana and okurigana spans must inherit the Japanese sentence font",
  );
});

test("JLPT and chat grammar examples stack vertically for full sentence width", () => {
  assert.match(
    css,
    /\.grammar-example-grid\s*\{[^}]*grid-template-columns:1fr;/u,
    "grammar examples must use one full-width column",
  );
});

test("number reference cards reserve enough horizontal reading space", () => {
  assert.match(css, /\.foundation-numbers \.foundation-reference-items\s*\{[^}]*repeat\(6,minmax\(0,1fr\)\)/u);
  assert.match(css, /\.foundation-numbers \.foundation-reference-item b\s*\{[^}]*white-space:nowrap;/u);
});

test("practical expression kana and okurigana keep the same size as the kanji base", () => {
  assert.doesNotMatch(
    css,
    /\.practical-expression-detail>header span\s*\{/u,
    "header label styling must not shrink every span produced by ruby markup",
  );
  assert.match(
    css,
    /\.practical-expression-detail>header h3>span\s*\{[^}]*font:inherit;/u,
    "plain kana and okurigana must inherit the practical expression heading font",
  );
});
