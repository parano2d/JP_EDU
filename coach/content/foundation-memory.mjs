const kanaRows = [
  ["あ행", "あいうえお", ["아", "이", "우", "에", "오"]],
  ["か행", "かきくけこ", ["카", "키", "쿠", "케", "코"]],
  ["さ행", "さしすせそ", ["사", "시", "스", "세", "소"]],
  ["た행", "たちつてと", ["타", "치", "쓰", "테", "토"]],
  ["な행", "なにぬねの", ["나", "니", "누", "네", "노"]],
  ["は행", "はひふへほ", ["하", "히", "후", "헤", "호"]],
  ["ま행", "まみむめも", ["마", "미", "무", "메", "모"]],
  ["や행", "やゆよ", ["야", "유", "요"]],
  ["ら행", "らりるれろ", ["라", "리", "루", "레", "로"]],
  ["わ행", "わをん", ["와", "오(조사)", "응·받침 ㄴ"]],
];

const kanaVoicedRows = [
  ["が행", "がぎぐげご", ["가", "기", "구", "게", "고"]],
  ["ざ행", "ざじずぜぞ", ["자", "지", "즈", "제", "조"]],
  ["だ행", "だぢづでど", ["다", "지", "즈", "데", "도"]],
  ["ば행", "ばびぶべぼ", ["바", "비", "부", "베", "보"]],
  ["ぱ행", "ぱぴぷぺぽ", ["파", "피", "푸", "페", "포"]],
];

const kanaYoonRows = [
  ["きゃ행", ["きゃ", "きゅ", "きょ"], ["캬", "큐", "쿄"]],
  ["ぎゃ행", ["ぎゃ", "ぎゅ", "ぎょ"], ["갸", "규", "교"]],
  ["しゃ행", ["しゃ", "しゅ", "しょ"], ["샤", "슈", "쇼"]],
  ["じゃ행", ["じゃ", "じゅ", "じょ"], ["자", "주", "조"]],
  ["ちゃ행", ["ちゃ", "ちゅ", "ちょ"], ["차", "추", "초"]],
  ["にゃ행", ["にゃ", "にゅ", "にょ"], ["냐", "뉴", "뇨"]],
  ["ひゃ행", ["ひゃ", "ひゅ", "ひょ"], ["햐", "휴", "효"]],
  ["びゃ행", ["びゃ", "びゅ", "びょ"], ["뱌", "뷰", "뵤"]],
  ["ぴゃ행", ["ぴゃ", "ぴゅ", "ぴょ"], ["퍄", "퓨", "표"]],
  ["みゃ행", ["みゃ", "みゅ", "みょ"], ["먀", "뮤", "묘"]],
  ["りゃ행", ["りゃ", "りゅ", "りょ"], ["랴", "류", "료"]],
];

function toKatakana(value) {
  return Array.from(value).map((character) => {
    const point = character.codePointAt(0);
    return point >= 0x3041 && point <= 0x3096 ? String.fromCodePoint(point + 0x60) : character;
  }).join("");
}

function kanaItems(rows, prefix, katakana = false) {
  return rows.flatMap(([group, characters, korean]) => {
    const values = Array.isArray(characters) ? characters : Array.from(characters);
    return values.map((character, index) => {
      const answer = katakana ? toKatakana(character) : character;
      const displayGroup = katakana ? toKatakana(group.replace("행", "")) + "행" : group;
      return {
        id: `${prefix}-${String(index + 1).padStart(2, "0")}-${answer.codePointAt(0).toString(16)}`,
        group: displayGroup,
        cue: `${displayGroup} · ${korean[index]}`,
        cueNote: "한국어 소리에 맞는 글자를 쓰세요.",
        answer,
        aliases: [],
        referenceLabel: korean[index],
      };
    });
  });
}

function readingItem(id, group, cue, answer, aliases = [], note = "히라가나로 읽기를 쓰세요.") {
  return { id, group, cue, cueNote: note, answer, aliases, referenceLabel: cue };
}

const basicNumbers = [
  ["0", "れい", ["ぜろ"]], ["1", "いち"], ["2", "に"], ["3", "さん"],
  ["4", "よん", ["し"]], ["5", "ご"], ["6", "ろく"], ["7", "なな", ["しち"]],
  ["8", "はち"], ["9", "きゅう", ["く"]], ["10", "じゅう"], ["20", "にじゅう"],
  ["30", "さんじゅう"], ["40", "よんじゅう"], ["50", "ごじゅう"], ["60", "ろくじゅう"],
  ["70", "ななじゅう"], ["80", "はちじゅう"], ["90", "きゅうじゅう"], ["100", "ひゃく"],
].map(([cue, answer, aliases = []], index) => readingItem(
  `number-basic-${index + 1}`,
  Number(cue) <= 10 ? "0~10 기본 수" : "20~100 단위 수",
  cue,
  answer,
  aliases,
));

const largeNumbers = [
  ["200", "にひゃく"], ["300", "さんびゃく"], ["400", "よんひゃく"], ["500", "ごひゃく"],
  ["600", "ろっぴゃく"], ["700", "ななひゃく"], ["800", "はっぴゃく"], ["900", "きゅうひゃく"],
  ["1,000", "せん"], ["2,000", "にせん"], ["3,000", "さんぜん"], ["4,000", "よんせん"],
  ["6,000", "ろくせん"], ["8,000", "はっせん"], ["10,000", "いちまん"],
  ["100,000", "じゅうまん"], ["1,000,000", "ひゃくまん"], ["100,000,000", "いちおく"],
].map(([cue, answer], index) => readingItem(`number-large-${index + 1}`, "큰 수·음운 변화", cue, answer));

const hours = [
  ["1시", "いちじ"], ["2시", "にじ"], ["3시", "さんじ"], ["4시", "よじ"],
  ["5시", "ごじ"], ["6시", "ろくじ"], ["7시", "しちじ"], ["8시", "はちじ"],
  ["9시", "くじ"], ["10시", "じゅうじ"], ["11시", "じゅういちじ"], ["12시", "じゅうにじ"],
  ["1분", "いっぷん"], ["2분", "にふん"], ["3분", "さんぷん"], ["4분", "よんぷん"],
  ["5분", "ごふん"], ["6분", "ろっぷん"], ["7분", "ななふん"], ["8분", "はっぷん"],
  ["9분", "きゅうふん"], ["10분", "じゅっぷん", ["じっぷん"]],
].map(([cue, answer, aliases = []], index) => readingItem(`time-${index + 1}`, cue.endsWith("시") ? "시각" : "분", cue, answer, aliases));

const monthsAndWeekdays = [
  ["1월", "いちがつ"], ["2월", "にがつ"], ["3월", "さんがつ"], ["4월", "しがつ"],
  ["5월", "ごがつ"], ["6월", "ろくがつ"], ["7월", "しちがつ"], ["8월", "はちがつ"],
  ["9월", "くがつ"], ["10월", "じゅうがつ"], ["11월", "じゅういちがつ"], ["12월", "じゅうにがつ"],
  ["월요일", "げつようび"], ["화요일", "かようび"], ["수요일", "すいようび"],
  ["목요일", "もくようび"], ["금요일", "きんようび"], ["토요일", "どようび"], ["일요일", "にちようび"],
].map(([cue, answer], index) => readingItem(`calendar-${index + 1}`, cue.endsWith("월") ? "월" : "요일", cue, answer));

const dateReadings = [
  "ついたち", "ふつか", "みっか", "よっか", "いつか", "むいか", "なのか", "ようか", "ここのか", "とおか",
  "じゅういちにち", "じゅうににち", "じゅうさんにち", "じゅうよっか", "じゅうごにち", "じゅうろくにち",
  "じゅうしちにち", "じゅうはちにち", "じゅうくにち", "はつか", "にじゅういちにち", "にじゅうににち",
  "にじゅうさんにち", "にじゅうよっか", "にじゅうごにち", "にじゅうろくにち", "にじゅうしちにち",
  "にじゅうはちにち", "にじゅうくにち", "さんじゅうにち", "さんじゅういちにち",
];
const dates = dateReadings.map((answer, index) => readingItem(`date-${index + 1}`, "날짜", `${index + 1}일`, answer));

function counterSet(prefix, group, label, readings) {
  return readings.map(([count, answer, aliases = []], index) => readingItem(
    `${prefix}-${index + 1}`, group, `${label} ${count}`, answer, aliases,
  ));
}

const nativeCounters = counterSet("counter-tsu", "고유어 개수", "물건", [
  ["1개", "ひとつ"], ["2개", "ふたつ"], ["3개", "みっつ"], ["4개", "よっつ"], ["5개", "いつつ"],
  ["6개", "むっつ"], ["7개", "ななつ"], ["8개", "やっつ"], ["9개", "ここのつ"], ["10개", "とお"],
]);
const peopleCounters = counterSet("counter-nin", "사람", "사람", [
  ["1명", "ひとり"], ["2명", "ふたり"], ["3명", "さんにん"], ["4명", "よにん"], ["5명", "ごにん"],
  ["6명", "ろくにん"], ["7명", "ななにん", ["しちにん"]], ["8명", "はちにん"], ["9명", "きゅうにん"], ["10명", "じゅうにん"],
]);
const objectCounters = [
  ...counterSet("counter-hon", "本 · 길고 가는 것", "병·자루", [
    ["1개", "いっぽん"], ["2개", "にほん"], ["3개", "さんぼん"], ["4개", "よんほん"], ["5개", "ごほん"],
    ["6개", "ろっぽん"], ["7개", "ななほん"], ["8개", "はっぽん"], ["9개", "きゅうほん"], ["10개", "じゅっぽん", ["じっぽん"]],
  ]),
  ...counterSet("counter-mai", "枚 · 얇고 평평한 것", "종이·장", [
    ["1장", "いちまい"], ["2장", "にまい"], ["3장", "さんまい"], ["4장", "よんまい"], ["5장", "ごまい"],
    ["6장", "ろくまい"], ["7장", "ななまい"], ["8장", "はちまい"], ["9장", "きゅうまい"], ["10장", "じゅうまい"],
  ]),
  ...counterSet("counter-satsu", "冊 · 책", "책", [
    ["1권", "いっさつ"], ["2권", "にさつ"], ["3권", "さんさつ"], ["4권", "よんさつ"], ["5권", "ごさつ"],
    ["6권", "ろくさつ"], ["7권", "ななさつ"], ["8권", "はっさつ"], ["9권", "きゅうさつ"], ["10권", "じゅっさつ", ["じっさつ"]],
  ]),
];
const dailyCounters = [
  ...counterSet("counter-dai", "台 · 기계·차량", "기계·차량", [
    ["1대", "いちだい"], ["2대", "にだい"], ["3대", "さんだい"], ["4대", "よんだい"], ["5대", "ごだい"],
    ["6대", "ろくだい"], ["7대", "ななだい"], ["8대", "はちだい"], ["9대", "きゅうだい"], ["10대", "じゅうだい"],
  ]),
  ...counterSet("counter-hiki", "匹 · 작은 동물", "동물", [
    ["1마리", "いっぴき"], ["2마리", "にひき"], ["3마리", "さんびき"], ["4마리", "よんひき"], ["5마리", "ごひき"],
    ["6마리", "ろっぴき"], ["7마리", "ななひき"], ["8마리", "はっぴき"], ["9마리", "きゅうひき"], ["10마리", "じゅっぴき", ["じっぴき"]],
  ]),
];

export const foundationModules = [
  {
    id: "hiragana", title: "히라가나 암기표", japanese: "ひらがな", icon: "あ",
    description: "기본 46자부터 탁음·반탁음과 요음까지 글자 회상을 점검합니다.",
    sets: [
      { id: "basic", title: "기본 46자", description: "청음과 ん을 확인합니다.", items: kanaItems(kanaRows, "hira-basic") },
      { id: "voiced", title: "탁음·반탁음 25자", description: "゛와 ゜가 붙은 글자를 확인합니다.", items: kanaItems(kanaVoicedRows, "hira-voiced") },
      { id: "yoon", title: "요음 33자", description: "작은 ゃ·ゅ·ょ 결합을 확인합니다.", items: kanaItems(kanaYoonRows, "hira-yoon") },
    ],
  },
  {
    id: "katakana", title: "가타카나 암기표", japanese: "カタカナ", icon: "カ",
    description: "잊기 쉬운 가타카나를 범위별로 다시 보고 약한 글자만 재시험합니다.",
    sets: [
      { id: "basic", title: "기본 46자", description: "외래어 학습의 바탕이 되는 기본 글자입니다.", items: kanaItems(kanaRows, "kata-basic", true) },
      { id: "voiced", title: "탁음·반탁음 25자", description: "ガ행부터 パ행까지 확인합니다.", items: kanaItems(kanaVoicedRows, "kata-voiced", true) },
      { id: "yoon", title: "요음 33자", description: "キャ·シュ·チョ 같은 결합을 확인합니다.", items: kanaItems(kanaYoonRows, "kata-yoon", true) },
    ],
  },
  {
    id: "numbers", title: "숫자 암기표", japanese: "数字", icon: "数",
    description: "기본 수와 300·600·800처럼 소리가 변하는 큰 수를 점검합니다.",
    sets: [
      { id: "basic", title: "0~100 핵심", description: "자주 쓰는 기본 수와 십 단위를 확인합니다.", items: basicNumbers },
      { id: "large", title: "백·천·만·억", description: "음운 변화가 있는 300·600·800·3000·8000을 포함합니다.", items: largeNumbers },
    ],
  },
  {
    id: "calendar", title: "시간·달력 암기표", japanese: "時間・暦", icon: "時",
    description: "시각, 분, 월, 날짜, 요일의 불규칙 읽기를 따로 다집니다.",
    sets: [
      { id: "time", title: "시각·분", description: "4시·7시·9시와 1분·6분·8분 같은 변화를 확인합니다.", items: hours },
      { id: "month-week", title: "월·요일", description: "4월·7월·9월과 일곱 요일을 확인합니다.", items: monthsAndWeekdays },
      { id: "dates", title: "1일~31일", description: "ついたち·ふつか·はつか 등 날짜 읽기를 확인합니다.", items: dates },
    ],
  },
  {
    id: "counters", title: "조수사 암기표", japanese: "助数詞", icon: "本",
    description: "대상을 세는 말과 숫자 결합 시 생기는 소리 변화를 점검합니다.",
    sets: [
      { id: "native", title: "～つ 1~10", description: "물건을 일반적으로 세는 고유어 표현입니다.", items: nativeCounters },
      { id: "people", title: "～人 1~10", description: "ひとり·ふたり·よにん을 포함합니다.", items: peopleCounters },
      { id: "objects", title: "～本·～枚·～冊", description: "모양과 종류에 따라 달라지는 대표 조수사입니다.", items: objectCounters },
      { id: "daily", title: "～台·～匹", description: "기계·차량과 작은 동물의 수를 셉니다.", items: dailyCounters },
    ],
  },
];

export function normalizeFoundationResponse(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s　。、，,.!！?？・]/gu, "");
}

export function findFoundationSet(moduleId, setId) {
  const module = foundationModules.find((entry) => entry.id === moduleId);
  const set = module?.sets.find((entry) => entry.id === setId);
  return module && set ? { module, set } : null;
}

export function publicFoundationCatalog() {
  return foundationModules.map((module) => ({
    id: module.id,
    title: module.title,
    japanese: module.japanese,
    icon: module.icon,
    description: module.description,
    sets: module.sets.map((set) => ({
      id: set.id,
      title: set.title,
      description: set.description,
      total: set.items.length,
      reference: set.items.map(({ id, group, referenceLabel, answer }) => ({ id, group, label: referenceLabel, value: answer })),
    })),
  }));
}

export function publicFoundationQuestions(moduleId, setId, itemIds = null) {
  const found = findFoundationSet(moduleId, setId);
  if (!found) throw new Error("기초 암기 범위를 찾을 수 없습니다.");
  const allowed = itemIds ? new Set(itemIds) : null;
  return found.set.items
    .filter((item) => !allowed || allowed.has(item.id))
    .map(({ id, group, cue, cueNote }) => ({ id, group, cue, cueNote }));
}

export function gradeFoundationResponses(moduleId, setId, responses = []) {
  const found = findFoundationSet(moduleId, setId);
  if (!found) throw new Error("기초 암기 범위를 찾을 수 없습니다.");
  const itemMap = new Map(found.set.items.map((item) => [item.id, item]));
  const seen = new Set();
  const details = responses.map((response) => {
    const item = itemMap.get(String(response.itemId || ""));
    if (!item || seen.has(item.id)) throw new Error("유효하지 않거나 중복된 암기 문항입니다.");
    seen.add(item.id);
    const normalized = normalizeFoundationResponse(response.response);
    const accepted = [item.answer, ...(item.aliases || [])].map(normalizeFoundationResponse);
    return {
      itemId: item.id,
      group: item.group,
      cue: item.cue,
      response: String(response.response || ""),
      correctAnswer: item.answer,
      correct: Boolean(normalized && accepted.includes(normalized)),
      elapsedMs: Math.max(0, Math.min(600_000, Number(response.elapsedMs) || 0)),
    };
  });
  if (!details.length) throw new Error("채점할 암기 문항이 없습니다.");
  const correct = details.filter((detail) => detail.correct).length;
  return {
    moduleId,
    setId,
    total: details.length,
    correct,
    accuracy: Math.round((correct / details.length) * 1000) / 10,
    details,
  };
}
