const moraToHangul = Object.freeze({
  あ: "아", い: "이", う: "우", え: "에", お: "오",
  か: "카", き: "키", く: "쿠", け: "케", こ: "코",
  さ: "사", し: "시", す: "스", せ: "세", そ: "소",
  た: "타", ち: "치", つ: "츠", て: "테", と: "토",
  な: "나", に: "니", ぬ: "누", ね: "네", の: "노",
  は: "하", ひ: "히", ふ: "후", へ: "헤", ほ: "호",
  ま: "마", み: "미", む: "무", め: "메", も: "모",
  や: "야", ゆ: "유", よ: "요",
  ら: "라", り: "리", る: "루", れ: "레", ろ: "로",
  わ: "와", を: "오",
  が: "가", ぎ: "기", ぐ: "구", げ: "게", ご: "고",
  ざ: "자", じ: "지", ず: "즈", ぜ: "제", ぞ: "조",
  だ: "다", ぢ: "지", づ: "즈", で: "데", ど: "도",
  ば: "바", び: "비", ぶ: "부", べ: "베", ぼ: "보",
  ぱ: "파", ぴ: "피", ぷ: "푸", ぺ: "페", ぽ: "포",
  ゔ: "부",
  きゃ: "캬", きゅ: "큐", きょ: "쿄",
  しゃ: "샤", しゅ: "슈", しょ: "쇼",
  ちゃ: "차", ちゅ: "추", ちょ: "초",
  にゃ: "냐", にゅ: "뉴", にょ: "뇨",
  ひゃ: "햐", ひゅ: "휴", ひょ: "효",
  みゃ: "먀", みゅ: "뮤", みょ: "묘",
  りゃ: "랴", りゅ: "류", りょ: "료",
  ぎゃ: "갸", ぎゅ: "규", ぎょ: "교",
  じゃ: "자", じゅ: "주", じょ: "조",
  びゃ: "뱌", びゅ: "뷰", びょ: "뵤",
  ぴゃ: "퍄", ぴゅ: "퓨", ぴょ: "표",
  うぃ: "위", うぇ: "웨", うぉ: "워",
  しぇ: "셰", じぇ: "제", ちぇ: "체",
  てぃ: "티", でぃ: "디", とぅ: "투", どぅ: "두",
  ふぁ: "파", ふぃ: "피", ふぇ: "페", ふぉ: "포",
  ゔぁ: "바", ゔぃ: "비", ゔぇ: "베", ゔぉ: "보",
  くぁ: "콰", ぐぁ: "과",
  ぁ: "아", ぃ: "이", ぅ: "우", ぇ: "에", ぉ: "오",
});

function withJongseong(text, jongseongIndex) {
  const characters = [...text];
  const last = characters.at(-1);
  if (!last) return text;
  const code = last.codePointAt(0);
  if (code < 0xac00 || code > 0xd7a3 || (code - 0xac00) % 28 !== 0) return text;
  characters[characters.length - 1] = String.fromCodePoint(code + jongseongIndex);
  return characters.join("");
}

export function toHiragana(value) {
  return [...String(value)].map((character) => {
    const code = character.codePointAt(0);
    return code >= 0x30a1 && code <= 0x30f6
      ? String.fromCodePoint(code - 0x60)
      : character;
  }).join("");
}

export function wordRubyMarkup(surface, reading) {
  const text = String(surface || "");
  if (!/[一-龯々]/u.test(text)) return text;
  const normalizedReading = toHiragana(reading || "");
  if (!normalizedReading) return text;
  const segments = text.match(/[一-龯々]+|[^一-龯々]+/gu) || [text];
  let cursor = 0;
  let output = "";
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    if (/[一-龯々]/u.test(segment)) {
      const nextKana = segments.slice(index + 1).find((value) => !/[一-龯々]/u.test(value));
      const anchor = nextKana ? toHiragana(nextKana) : "";
      // Reserve at least one mora for the kanji run.  Searching from the
      // current cursor fails for readings such as 言い（いい） because the
      // okurigana い also occurs at position zero.
      // Okurigana is a written suffix, so match its final occurrence in the
      // reading. Using the first occurrence truncates words such as
      // 黄色い（きいろい）to 黄色[き]い.
      const anchorIndex = anchor ? normalizedReading.lastIndexOf(anchor) : normalizedReading.length;
      if (anchorIndex < cursor) return `${text}[${normalizedReading}]`;
      const ruby = normalizedReading.slice(cursor, anchorIndex);
      if (!ruby) return `${text}[${normalizedReading}]`;
      output += `${segment}[${ruby}]`;
      cursor = anchorIndex;
    } else {
      const kana = toHiragana(segment);
      if (normalizedReading.startsWith(kana, cursor)) cursor += kana.length;
      output += segment;
    }
  }
  return output;
}

export function kanaToHangul(value) {
  const reading = toHiragana(value);
  let output = "";
  for (let index = 0; index < reading.length; index++) {
    const character = reading[index];
    if (character === "ー") continue;
    if (character === "ん") {
      const combined = withJongseong(output, 4);
      output = combined === output ? `${output}ㄴ` : combined;
      continue;
    }
    if (character === "っ") {
      const combined = withJongseong(output, 19);
      output = combined === output ? `${output}ㅅ` : combined;
      continue;
    }
    const pair = `${character}${reading[index + 1] || ""}`;
    if (moraToHangul[pair]) {
      output += moraToHangul[pair];
      index++;
      continue;
    }
    output += moraToHangul[character] || character;
  }
  return output;
}

export function vocabularyReadingAids(reading) {
  const hiragana = toHiragana(reading);
  return {
    hiragana,
    korean: kanaToHangul(hiragana),
  };
}
