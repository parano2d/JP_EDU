import { toHiragana } from "./reading-aids.mjs";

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

const GODAN_RU_FALLBACKS = new Set([
  "帰る", "入る", "走る", "切る", "知る", "要る", "減る", "滑る", "参る", "限る", "握る", "焦る", "しゃべる",
]);

const ADVERBS_WITH_NI = new Set(["すぐ", "直ぐ", "既に", "さらに", "更に", "徐々", "徐々に"]);
const SPECIAL_NA_MODIFIERS = new Map([["同じ", "同じ"]]);

export function parseTeachingFields(back = "") {
  const fields = {};
  for (const line of String(back).split("\n")) {
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const label = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (label && value) fields[label] = value;
  }
  return fields;
}

export function normalizeVocabularyPos(value = "") {
  const key = String(value).trim();
  return ({
    "명사": "noun",
    "동사": "verb",
    "い형용사": "i-adjective",
    "な형용사": "na-adjective",
    "부사": "adverb",
    "명사·する동사": "noun-suru",
  })[key] || key;
}

function row(form, completed, formation, use) {
  return { form, completed, formation, use };
}

function memoryAidForGuide(guide) {
  const morphology = guide.morphologyClass;
  if (["godan", "godan-iku", "godan-u-special", "godan-aru-polite", "godan-aru-negative"].includes(morphology)) {
    return {
      badge: "1그룹 · 5단동사",
      rule: "사전형의 마지막 음절이 う・く・ぐ・す・つ・ぬ・ぶ・む・る 중 하나입니다. 활용할 때 마지막 음절의 단이 바뀝니다.",
      formation: "ます형은 마지막 음절을 い단으로, ない형은 기본적으로 あ단으로 바꿉니다.",
      examples: ["書く → 書きます／書かない", "読む → 読みます／読まない", "死ぬ → 死にます／死なない"],
      caution: "る로 끝나는 동사도 帰る・走る・入る・知る・切る처럼 1그룹인 경우가 있으므로 단순히 る만 보고 판단하지 않습니다.",
    };
  }
  if (morphology === "ichidan") {
    return {
      badge: "2그룹 · 1단동사",
      rule: "대부분 る 바로 앞 음절이 い단 또는 え단입니다. 활용할 때 마지막 る를 떼고 어미를 붙입니다.",
      formation: "食べる → 食べ＋ます／ない／た, 見る → 見＋ます／ない／た",
      examples: ["食べる → 食べます／食べない", "見る → 見ます／見ない", "起きる → 起きます／起きない"],
      caution: "帰る・走る・入る・知る・切る 등은 이 모양과 비슷해도 1그룹입니다. 현재 카드의 그룹 표기를 우선 확인하세요.",
    };
  }
  if (["irregular-suru", "irregular-kuru", "zuru"].includes(morphology)) {
    return {
      badge: "3그룹 · 불규칙동사",
      rule: "기본 불규칙동사는 する와 来る 두 계열입니다. 규칙을 적용하지 않고 활용 묶음으로 외웁니다.",
      formation: "する → します／しない／した, 来る → 来ます／来ない／来た",
      examples: ["勉強する → 勉強します／勉強しない", "来る → 来ます（きます）／来ない（こない）"],
      caution: "来る는 활용에 따라 읽기가 くる・きます・こない처럼 달라집니다.",
    };
  }
  if (morphology === "noun-suru") {
    return {
      badge: "명사＋する · 3그룹",
      rule: "명사로도 쓰이고 뒤에 する를 붙이면 3그룹 동사가 됩니다. 활용은 する 부분만 바뀝니다.",
      formation: "確認＋する → 確認します／確認しない／確認した",
      examples: ["勉強 → 勉強する", "確認 → 確認します", "連絡 → 連絡しなかった"],
      caution: "문장 안에서 명사로 쓰였는지 행동을 나타내는 する동사로 쓰였는지 구분하세요.",
    };
  }
  if (morphology === "i-adjective") {
    return {
      badge: "い형용사",
      rule: "기본형이 보통 い로 끝납니다. 활용할 때 마지막 い를 떼고 くない・かった・くなかった 등을 붙입니다.",
      formation: "高い → 高くない／高かった／高くなかった",
      examples: ["忙しい → 忙しくない", "難しい → 難しかった", "いい → よくない"],
      caution: "きれい・嫌い는 い로 끝나지만 な형용사입니다. 또한 いい의 활용 어간은 よ-입니다.",
    };
  }
  if (morphology === "na-adjective") {
    return {
      badge: "な형용사",
      rule: "명사를 꾸밀 때 단어 뒤에 な를 붙입니다. 서술할 때는 だ・です 계열이 변합니다.",
      formation: "静かだ → 静かではない／静かだった／静かではなかった",
      examples: ["静かな町", "必要ではない", "便利だった"],
      caution: "きれい・嫌い처럼 い로 끝나는 な형용사도 있으므로 명사 앞에서 な가 붙는지를 확인하세요.",
    };
  }
  if (morphology === "noun") {
    return {
      badge: "명사",
      rule: "명사 자체는 활용하지 않습니다. 뒤에 붙는 판단 표현 だ・です・ではない・だった가 변합니다.",
      formation: "学生だ → 学生ではない／学生だった／学生ではなかった",
      examples: ["会社です", "休みではない", "予定だった"],
      caution: "명사의 형태 변화가 아니라 명사 뒤의 서술 표현이 바뀌는 구조입니다.",
    };
  }
  if (morphology === "invariable-adverb") {
    return {
      badge: "부사 · 기본적으로 불변",
      rule: "부사는 대부분 어미가 활용하지 않고 동사·형용사 또는 문장 전체를 꾸밉니다.",
      formation: "형태는 유지하고 필요한 경우 と 또는 に와 결합합니다.",
      examples: ["ゆっくり話す", "はっきりと答える", "すぐに行く"],
      caution: "모든 부사에 と나 に를 붙이는 것은 아니므로 현재 표의 결합형을 확인하세요.",
    };
  }
  return null;
}

function withCompletePastNegative(guide, word) {
  if (!Array.isArray(guide.rows) || guide.rows.some((item) => item.form.includes("과거 부정"))) return guide;
  let addition = null;
  if (guide.morphologyClass === "na-adjective") {
    addition = row("과거 부정형", `${word}ではなかった`, "어간＋ではなかった", "보통체 과거 부정");
  } else if (guide.morphologyClass === "noun") {
    addition = row("과거 부정", `${word}ではなかった`, "명사＋ではなかった", "과거 부정 판단");
  } else if (guide.morphologyClass === "noun-suru") {
    addition = row("과거 부정형", `${word}しなかった`, "する → しなかった", "보통체 과거 부정");
  }
  if (!addition) return guide;
  const rows = [...guide.rows];
  const pastIndex = rows.findIndex((item) => item.form === "과거형" || item.form === "과거");
  rows.splice(pastIndex >= 0 ? pastIndex + 1 : rows.length, 0, addition);
  return { ...guide, rows };
}

function fallbackIchidan(word, reading) {
  if (!word.endsWith("る") || GODAN_RU_FALLBACKS.has(word)) return false;
  const kana = [...toHiragana(reading)];
  return /[いきしちにひみりぎじぢびぴえけせてねへめれげぜでべぺ]/u.test(kana.at(-2) || "");
}

export function verbMorphology(word, reading, rawPos = []) {
  const tags = new Set(rawPos);
  if (tags.has("vk")) return "irregular-kuru";
  if (["vs", "vs-i", "vs-s", "vs-c"].some((tag) => tags.has(tag)) && word.endsWith("する")) return "irregular-suru";
  if (tags.has("vz")) return "zuru";
  if (tags.has("v5aru")) return "godan-aru-polite";
  if (tags.has("v5r-i")) return "godan-aru-negative";
  if (tags.has("v5k-s")) return "godan-iku";
  if (tags.has("v5u-s")) return "godan-u-special";
  if (tags.has("v1") || tags.has("v1-s")) return "ichidan";
  if ([...tags].some((tag) => /^v5/u.test(tag))) return "godan";
  if (word === "する" || word.endsWith("する")) return "irregular-suru";
  if (word === "来る" || word.endsWith("来る") || word.endsWith("くる")) return "irregular-kuru";
  if (word === "行く" || word.endsWith("いく")) return "godan-iku";
  return fallbackIchidan(word, reading) ? "ichidan" : GODAN_ENDINGS[[...word].at(-1)] ? "godan" : "unverified";
}

function transitivityLabel(rawPos) {
  const tags = new Set(rawPos);
  if (tags.has("vi") && tags.has("vt")) return " · 자동사·타동사 용법 있음";
  if (tags.has("vi")) return " · 자동사";
  if (tags.has("vt")) return " · 타동사";
  return "";
}

function verbGuide(word, reading, rawPos) {
  const morphology = verbMorphology(word, reading, rawPos);
  let polite;
  let negative;
  let te;
  let past;
  let rules;
  let groupLabel;
  let exceptionCode = null;
  const characters = [...word];
  const ending = characters.at(-1) || "";
  const stem = characters.slice(0, -1).join("");

  if (morphology === "irregular-suru") {
    const prefix = word.slice(0, -2);
    polite = `${prefix}します`; negative = `${prefix}しない`; te = `${prefix}して`; past = `${prefix}した`;
    rules = ["する → します", "する → しない", "する → して", "する → した"];
    groupLabel = "3류 불규칙 동사"; exceptionCode = "suru-irregular";
  } else if (morphology === "irregular-kuru") {
    const kanjiSuffix = word.endsWith("来る");
    const prefix = word.slice(0, -2);
    polite = `${prefix}${kanjiSuffix ? "来ます" : "きます"}`;
    negative = `${prefix}${kanjiSuffix ? "来ない" : "こない"}`;
    te = `${prefix}${kanjiSuffix ? "来て" : "きて"}`;
    past = `${prefix}${kanjiSuffix ? "来た" : "きた"}`;
    rules = ["くる → きます", "くる → こない", "くる → きて", "くる → きた"];
    groupLabel = "3류 불규칙 동사"; exceptionCode = "kuru-irregular";
  } else if (morphology === "zuru") {
    const prefix = word.slice(0, -2);
    polite = `${prefix}じます`; negative = `${prefix}じない`; te = `${prefix}じて`; past = `${prefix}じた`;
    rules = ["ずる → じます", "ずる → じない", "ずる → じて", "ずる → じた"];
    groupLabel = "3류에 준하는 ずる 동사"; exceptionCode = "zuru-modern";
  } else if (morphology === "ichidan") {
    polite = `${stem}ます`; negative = `${stem}ない`; te = `${stem}て`; past = `${stem}た`;
    rules = ["마지막 る 제거＋ます", "마지막 る 제거＋ない", "마지막 る 제거＋て", "마지막 る 제거＋た"];
    groupLabel = "2류(1단) 동사";
  } else if (morphology === "godan-aru-polite") {
    polite = `${stem}います`; negative = `${stem}らない`; te = `${stem}って`; past = `${stem}った`;
    rules = ["る → います(특수 정중형)", "る → らない", "る → って", "る → った"];
    groupLabel = "1류(5단) 특수 존경 동사"; exceptionCode = "aru-polite-special";
  } else if (morphology === "godan-aru-negative") {
    const prefix = word.slice(0, -2);
    polite = `${prefix}あります`; negative = `${prefix}ない`; te = `${prefix}あって`; past = `${prefix}あった`;
    if (word === "である") negative = "ではない";
    if (word === "でもある") negative = "でもない";
    rules = ["ある → あります", "ある → ない(특수 부정)", "ある → あって", "ある → あった"];
    groupLabel = "1류(5단) ある 계열"; exceptionCode = "aru-negative-special";
  } else if (["godan", "godan-iku", "godan-u-special"].includes(morphology) && GODAN_ENDINGS[ending]) {
    const values = GODAN_ENDINGS[ending];
    polite = `${stem}${values.polite}`; negative = `${stem}${values.negative}`;
    te = morphology === "godan-iku" ? `${stem}って` : morphology === "godan-u-special" ? `${word}て` : `${stem}${values.te}`;
    past = morphology === "godan-iku" ? `${stem}った` : morphology === "godan-u-special" ? `${word}た` : `${stem}${values.past}`;
    rules = [`${ending} → ${values.polite}`, `${ending} → ${values.negative}`, `${ending} → ${morphology === "godan-iku" ? "って" : morphology === "godan-u-special" ? "うて" : values.te}`, `${ending} → ${morphology === "godan-iku" ? "った" : morphology === "godan-u-special" ? "うた" : values.past}`];
    groupLabel = "1류(5단) 동사";
    if (morphology !== "godan") exceptionCode = morphology === "godan-iku" ? "iku-special" : "u-special";
  } else {
    return {
      kind: "conjugation", title: "동사 활용", morphologyClass: "unverified", groupLabel: "활용군 검수 필요",
      exceptionCode: "unverified-verb", reviewStatus: "needs-review",
      note: "활용군을 확정할 수 없어 추측 활용형을 표시하지 않습니다.",
      rows: [row("사전형", word, "기본형", "사전 표제형과 보통체 현재·미래")],
    };
  }

  return {
    kind: "conjugation", title: "동사 활용", morphologyClass: morphology,
    groupLabel: `${groupLabel}${transitivityLabel(rawPos)}`, exceptionCode,
    reviewStatus: rawPos.length ? "jmdict-verified" : exceptionCode ? "exception-reviewed" : "rule-generated",
    note: "て형은 연결뿐 아니라 요청·진행·상태 표현을 만드는 기반입니다.",
    rows: [
      row("사전형", word, "기본형", "보통체의 현재·미래, 사전 표제형"),
      row("정중형", polite, rules[0], "정중한 현재·미래 표현"),
      row("부정형", negative, rules[1], "보통체 부정"),
      row("て형", te, rules[2], "문장 연결·요청·보조 표현의 기반"),
      row("과거형", past, rules[3], "보통체 과거·완료"),
      row("과거 부정형", negative.endsWith("ない") ? `${negative.slice(0, -2)}なかった` : negative, "ない → なかった", "보통체 과거 부정"),
    ],
  };
}

function iAdjectiveStem(word) {
  if (["いい", "良い"].includes(word)) return { stem: "よ", exceptionCode: "ii-special" };
  if (["かっこいい", "格好いい", "気持ちいい", "気持ち良い"].includes(word)) return { stem: word.replace(/(?:いい|良い)$/u, "よ"), exceptionCode: "ii-compound-special" };
  return { stem: [...word].slice(0, -1).join(""), exceptionCode: null };
}

function iAdjectiveGuide(word, rawPos) {
  if (!word.endsWith("い") && !word.endsWith("良い")) return {
    kind: "conjugation", title: "い형용사 활용", morphologyClass: "unverified", groupLabel: "어미 검수 필요",
    exceptionCode: "unverified-i-adjective", reviewStatus: "needs-review", note: "어미를 확정할 수 없어 추측 활용형을 표시하지 않습니다.",
    rows: [row("기본형", word, "기본형", "현재 상태와 명사 수식")],
  };
  const { stem, exceptionCode } = iAdjectiveStem(word);
  return {
    kind: "conjugation", title: "い형용사 활용", morphologyClass: "i-adjective", groupLabel: "い형용사",
    exceptionCode, reviewStatus: rawPos.length ? "jmdict-verified" : exceptionCode ? "exception-reviewed" : "rule-generated",
    note: "정중체에서는 각 완성형 뒤에 です를 붙일 수 있습니다.",
    rows: [
      row("기본형", word, "기본형 유지", "현재 상태·명사 수식"),
      row("부정형", `${stem}くない`, "い → くない", "현재 부정"),
      row("과거형", `${stem}かった`, "い → かった", "과거"),
      row("과거 부정형", `${stem}くなかった`, "い → くなかった", "과거 부정"),
      row("연결형", `${stem}くて`, "い → くて", "상태·이유 연결"),
      row("동사 수식형", `${stem}く`, "い → く", "동작의 정도·방식"),
      row("조건형", `${stem}ければ`, "い → ければ", "조건 표현"),
    ],
  };
}

function naAdjectiveGuide(word, rawPos) {
  const modifier = SPECIAL_NA_MODIFIERS.get(word) || `${word}な`;
  const exceptionCode = SPECIAL_NA_MODIFIERS.has(word) ? "same-modifier" : null;
  return {
    kind: "connection", title: "な형용사 문장 결합", morphologyClass: "na-adjective", groupLabel: "な형용사",
    exceptionCode, reviewStatus: rawPos.length ? "jmdict-verified" : exceptionCode ? "exception-reviewed" : "rule-generated",
    note: "어간 자체보다 뒤에 붙는 판정 표현·な·に·で가 바뀝니다.",
    rows: [
      row("보통형", `${word}だ`, "어간＋だ", "보통체 서술"),
      row("정중형", `${word}です`, "어간＋です", "정중한 서술"),
      row("부정형", `${word}ではない`, "어간＋ではない", "현재 부정"),
      row("과거형", `${word}だった`, "어간＋だった", "보통체 과거"),
      row("명사 수식형", modifier, exceptionCode ? "그대로＋명사(특수)" : "어간＋な＋명사", "명사 꾸미기"),
      row("동사 수식형", `${word}に`, "어간＋に＋동사", "동작의 방식·상태"),
      row("연결형", `${word}で`, "어간＋で", "상태·문장 연결"),
    ],
  };
}

function nounGuide(word, rawPos) {
  return {
    kind: "connection", title: "명사 문장 결합", morphologyClass: "noun", groupLabel: "명사",
    exceptionCode: null, reviewStatus: rawPos.length ? "jmdict-verified" : "rule-generated",
    note: "명사 자체가 활용하는 것이 아니라 뒤의 판정 표현과 조사가 달라집니다.",
    rows: [
      row("정중 서술", `${word}です`, "명사＋です", "정중한 판단·소개"),
      row("부정", `${word}ではない`, "명사＋ではない", "현재 부정 판단"),
      row("과거", `${word}だった`, "명사＋だった", "보통체 과거 판단"),
      row("명사 수식", `${word}の`, "명사＋の＋명사", "소속·종류·관계"),
      row("연결", `${word}で`, "명사＋で", "판단·정보 연결"),
    ],
  };
}

function adverbGuide(word, rawPos) {
  const tags = new Set(rawPos);
  const rows = [row("기본 수식", word, "형태 변화 없음", "동사·형용사 또는 문장 전체를 꾸밈")];
  const exceptionCodes = [];
  if (tags.has("adv-to")) {
    rows.push(row("と 결합", `${word}と`, "부사＋と", "동작의 방식·상태를 또렷하게 연결"));
    exceptionCodes.push("adv-to");
  }
  if (ADVERBS_WITH_NI.has(word)) {
    const base = word.endsWith("に") ? word : `${word}に`;
    rows.push(row("に 결합", base, word.endsWith("に") ? "이미 に 포함" : "부사＋に", "시간·변화·방식 표현"));
    exceptionCodes.push("adv-ni");
  }
  return {
    kind: "usage", title: "부사 용법", morphologyClass: "invariable-adverb", groupLabel: tags.has("adv-to") ? "부사·と 결합 가능" : "형태가 변하지 않는 부사",
    exceptionCode: exceptionCodes.join(",") || null, reviewStatus: rawPos.length ? "jmdict-verified" : "rule-generated",
    note: "부사는 원칙적으로 활용하지 않으며, 확인된 조사 결합만 별도 행으로 표시합니다.", rows,
  };
}

function nounSuruGuide(word, rawPos) {
  return {
    kind: "connection", title: "명사·する동사 활용", morphologyClass: "noun-suru", groupLabel: "명사와 する동사 두 용법",
    exceptionCode: "suru-compound", reviewStatus: rawPos.length ? "jmdict-verified" : "rule-generated",
    note: "명사로도 쓰이고 する를 붙여 동작으로도 표현합니다.",
    rows: [
      row("명사 용법", word, "명사 그대로", "행위·개념을 명사로 지칭"),
      row("사전형", `${word}する`, "명사＋する", "행동 표현"),
      row("정중형", `${word}します`, "する → します", "정중한 현재·미래"),
      row("부정형", `${word}しない`, "する → しない", "보통체 부정"),
      row("て형", `${word}して`, "する → して", "연결·요청·보조 표현의 기반"),
      row("과거형", `${word}した`, "する → した", "보통체 과거·완료"),
    ],
  };
}

export function vocabularyUsageGuide({ word, reading = "", pos, rawPos = [] }) {
  const normalizedPos = normalizeVocabularyPos(pos);
  const tags = [...new Set(rawPos)].sort();
  let guide;
  if (normalizedPos === "verb") guide = verbGuide(word, reading, tags);
  else if (normalizedPos === "i-adjective") guide = iAdjectiveGuide(word, tags);
  else if (normalizedPos === "na-adjective") guide = naAdjectiveGuide(word, tags);
  else if (normalizedPos === "noun") guide = nounGuide(word, tags);
  else if (normalizedPos === "adverb") guide = adverbGuide(word, tags);
  else if (normalizedPos === "noun-suru") guide = nounSuruGuide(word, tags);
  else guide = {
    kind: "usage", title: "용법", morphologyClass: "unverified", groupLabel: "품사 검수 필요",
    exceptionCode: "unknown-pos", reviewStatus: "needs-review", note: "품사를 확정할 수 없어 용법을 추측하지 않습니다.", rows: [],
  };
  guide = withCompletePastNegative(guide, word);
  return { version: 2, posCode: normalizedPos, rawPos: tags, ...guide, memoryAid: memoryAidForGuide(guide) };
}

export function usageProfileFromCard(card, rawPos = []) {
  const fields = parseTeachingFields(card.back);
  const guide = vocabularyUsageGuide({
    word: card.front,
    reading: fields["히라가나 읽기"] || "",
    pos: fields["품사"] || "",
    rawPos,
  });
  return {
    cardId: card.id,
    posCode: guide.posCode,
    morphologyClass: guide.morphologyClass,
    usageKind: guide.kind,
    rawPos: guide.rawPos,
    guide,
    exceptionCode: guide.exceptionCode,
    source: rawPos.length ? "JMdict" : card.source || "card-rule",
    reviewStatus: guide.reviewStatus,
  };
}
