import { toHiragana } from "./reading-aids.mjs";

const GODAN_RU_EXCEPTIONS = new Set([
  "帰る", "入る", "走る", "切る", "知る", "要る", "減る", "滑る", "参る", "限る", "握る", "焦る", "しゃべる",
]);

const GODAN_ENDINGS = Object.freeze({
  "う": { polite: "います", negative: "わない", te: "って", past: "った" },
  "く": { polite: "きます", negative: "かない", te: "いて", past: "いた" },
  "ぐ": { polite: "ぎます", negative: "がない", te: "いで", past: "いだ" },
  "す": { polite: "します", negative: "さない", te: "して", past: "した" },
  "つ": { polite: "ちます", negative: "たない", te: "って", past: "った" },
  "ぬ": { polite: "にます", negative: "なない", te: "んで", past: "んだ" },
  "ぶ": { polite: "びます", negative: "ばない", te: "んで", past: "んだ" },
  "む": { polite: "みます", negative: "まない", te: "んで", past: "んだ" },
  "る": { polite: "ります", negative: "らない", te: "って", past: "った" },
});

function isIchidanVerb(word, reading) {
  if (!word.endsWith("る") || GODAN_RU_EXCEPTIONS.has(word)) return false;
  const kana = [...toHiragana(reading)];
  const beforeRu = kana.at(-2) || "";
  return /[いきしちにひみりぎじぢびぴえけせてねへめれげぜでべぺ]/u.test(beforeRu);
}

function verbConjugation(word, reading) {
  if (word === "する") return {
    forms: "する → します(정중) · しない(부정) · して(연결) · した(과거)",
    rule: "する → します / しない / して / した",
  };
  if (word === "来る") return {
    forms: "来る → 来ます(정중) · 来ない(부정) · 来て(연결) · 来た(과거)",
    rule: "くる → きます / こない / きて / きた",
  };

  const characters = [...word];
  const ending = characters.at(-1) || "";
  const stem = characters.slice(0, -1).join("");
  if (isIchidanVerb(word, reading)) return {
    forms: `${word} → ${stem}ます(정중) · ${stem}ない(부정) · ${stem}て(연결) · ${stem}た(과거)`,
    rule: "～る → ～ます / ～ない / ～て / ～た (마지막 る 제거)",
  };

  const endings = GODAN_ENDINGS[ending];
  if (!endings) return null;
  const te = word === "行く" ? "行って" : `${stem}${endings.te}`;
  const past = word === "行く" ? "行った" : `${stem}${endings.past}`;
  const teRule = word === "行く" ? "～って" : `～${endings.te}`;
  const pastRule = word === "行く" ? "～った" : `～${endings.past}`;
  return {
    forms: `${word} → ${stem}${endings.polite}(정중) · ${stem}${endings.negative}(부정) · ${te}(연결) · ${past}(과거)`,
    rule: `～${ending} → ～${endings.polite} / ～${endings.negative} / ${teRule} / ${pastRule}`,
  };
}

export function vocabularyConjugation(word, reading, pos) {
  if (pos === "verb") return verbConjugation(word, reading);
  if (pos === "noun-suru") return {
    forms: `${word}する → ${word}します(정중) · ${word}しない(부정) · ${word}して(연결) · ${word}した(과거)`,
    rule: "する → します / しない / して / した",
  };
  if (pos === "i-adjective") {
    if (word === "いい") return {
      forms: "いい → よくない(부정) · よかった(과거) · よく(동사 수식)",
      rule: "いい는 활용할 때 よい의 형태를 사용: よくない / よかった / よく",
    };
    const stem = [...word].slice(0, -1).join("");
    return {
      forms: `${word} → ${stem}くない(부정) · ${stem}かった(과거) · ${stem}く(동사 수식)`,
      rule: "～い → ～くない / ～かった / ～く (마지막 い 교체)",
    };
  }
  if (pos === "na-adjective") return {
    forms: `${word} → ${word}です(정중) · ${word}ではない(부정) · ${word}でした(과거) · ${word}に(동사 수식)`,
    rule: "어간 유지 + です / ではない / でした, 동사 앞에서는 に",
  };
  return null;
}
