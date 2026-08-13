import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import kuromoji from "kuromoji";
import { n3GrammarCatalog } from "./n3-grammar-catalog.mjs";
import { grammarRoadmap } from "./n3-grammar.mjs";
import { wordRubyMarkup } from "./reading-aids.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));

function tokenizer() {
  return new Promise((resolve, reject) => {
    kuromoji.builder({ dicPath: path.join(root, "../../node_modules/kuromoji/dict") }).build((error, value) => {
      if (error) reject(error);
      else resolve(value);
    });
  });
}

function ruby(tokens) {
  return tokens.map((token) => {
    if (!/[一-龯々]/u.test(token.surface_form) || !token.reading || token.reading === "*") return token.surface_form;
    return wordRubyMarkup(token.surface_form, token.reading);
  }).join("");
}

function fourPieces(tokens) {
  const pieces = [];
  for (let index = 0; index < 4; index++) {
    const start = Math.floor((tokens.length * index) / 4);
    const end = Math.floor((tokens.length * (index + 1)) / 4);
    pieces.push(tokens.slice(start, Math.max(end, start + 1)).map((token) => token.surface_form).join(""));
  }
  return pieces.filter(Boolean);
}

const familyGuidance = Object.freeze({
  "시간·상태": {
    constraint: "동작의 시작 전·진행 중·완료 후 중 어느 시점을 나타내는지 문맥으로 구별한다.",
    commonError: "앞 동사의 시제와 문형이 가리키는 시간 범위를 함께 확인한다.",
  },
  "이유·대조·양보": {
    constraint: "원인인지 대조인지, 결과가 긍정인지 부정인지에 따라 표현을 고른다.",
    commonError: "おかげで와 せいで처럼 평가 방향이 다른 표현을 바꾸어 쓰지 않는다.",
  },
  "목적·결정·변화": {
    constraint: "의지동사 여부와 결정 주체가 본인인지 외부인지 확인한다.",
    commonError: "ために와 ように, ことにする와 ことになる의 주체 차이를 구별한다.",
  },
  "추측·전문·양태": {
    constraint: "직접 관찰, 전해 들은 정보, 논리적 확신 중 근거의 종류를 확인한다.",
    commonError: "様態そうだ와 伝聞そうだ의 접속 형태를 섞지 않는다.",
  },
  "정도·비교·제한": {
    constraint: "비교 기준과 한정 범위를 문장 안에서 분명히 확인한다.",
    commonError: "しか 뒤에는 반드시 부정형을 쓰고, だけ 뒤에는 긍정형도 쓸 수 있다.",
  },
  "관계·부가·대상": {
    constraint: "사람의 관점, 정보의 출처, 행위의 수단 중 어떤 관계인지 구별한다.",
    commonError: "による·によって·によると의 뒤 구조와 기능을 동일하게 취급하지 않는다.",
  },
  "담화·전환": {
    constraint: "앞말을 인용·수정·대체·추가하는 담화 기능을 문맥에서 확인한다.",
    commonError: "とおり와 まま처럼 비슷해 보이는 상태 표현의 의미를 구별한다.",
  },
  "판단·실용 확장": {
    constraint: "화자의 판단 강도, 사회적 제약, 상대와의 높임 관계를 함께 확인한다.",
    commonError: "의무·추측·허가·수혜 표현의 주체와 높임 방향을 바꾸지 않는다.",
  },
});

const acceptedByForm = Object.freeze({
  "～間／間に": ["間"],
  "～だろう／でしょう": ["だろう"],
  "～くらい／ぐらい": ["くらいです"],
  "～にかわって／～にかわり": ["にかわり"],
  "～なくちゃ／なきゃ": ["なきゃ"],
});

function stableDistractors(rows, currentIndex, answer) {
  const family = rows[currentIndex].family;
  const candidates = [];
  for (let distance = 1; candidates.length < 3 && distance < rows.length; distance++) {
    for (const index of [currentIndex - distance, currentIndex + distance]) {
      const row = rows[index];
      if (!row || row.family !== family) continue;
      const value = row.answer;
      if (value !== answer && !candidates.includes(value)) candidates.push(value);
      if (candidates.length === 3) break;
    }
  }
  if (candidates.length < 3) throw new Error(`${rows[currentIndex].form}: insufficient distractors`);
  return candidates;
}

async function main() {
  const target = grammarRoadmap.slice(40);
  const catalog = new Map(n3GrammarCatalog.map((row) => [row[0], row]));
  const tokenizerValue = await tokenizer();
  const base = target.map((point, index) => {
    const row = catalog.get(point.form);
    if (!row) throw new Error(`missing catalog row: ${point.form}`);
    const [, meaning, connection, example, exampleMeaning, answer] = row;
    if (!example.includes(answer)) throw new Error(`${point.form}: example does not contain answer ${answer}`);
    const tokens = tokenizerValue.tokenize(example);
    const pieces = fourPieces(tokens);
    if (pieces.length !== 4 || pieces.join("") !== example) throw new Error(`${point.form}: unable to make four order pieces`);
    return {
      id: `grammar-n3-${String(index + 41).padStart(3, "0")}`,
      day: 21 + Math.floor(index / 2),
      form: point.form,
      family: point.family,
      front: example.replace(answer, "（　）"),
      answer,
      accepted: acceptedByForm[point.form] || [],
      meaning,
      function: `${meaning}의 의미와 문장 관계를 나타낸다.`,
      connection,
      constraint: familyGuidance[point.family].constraint,
      register: point.phase === "대조·응용" ? "일반 문장과 JLPT 독해에서 자주 쓰며 높임 관계를 확인" : "회화와 일반적인 설명문에서 사용",
      commonError: familyGuidance[point.family].commonError,
      example,
      exampleRuby: ruby(tokens),
      exampleMeaning,
      orderPieces: pieces,
      orderAnswer: example,
      productionCue: exampleMeaning,
      productionAnswer: example,
      tags: [point.phase === "대조·응용" ? "n3-application" : "n3-core", point.family],
    };
  });
  const cards = base.map((card, index) => {
    const distractors = stableDistractors(base, index, card.answer);
    const contrastIndex = index % 2 === 0 ? Math.min(index + 1, base.length - 1) : index - 1;
    const contrastCard = base[contrastIndex];
    return {
      ...card,
      contrast: `${card.form} ↔ ${contrastCard.form}: ${contrastCard.meaning}`,
      distractors,
      textCue: card.front,
      textAnswer: card.answer,
      textOptions: [card.answer, ...distractors],
    };
  });
  const output = path.join(root, "n3-grammar-days21-90.mjs");
  fs.writeFileSync(output, `// Generated from n3-grammar-catalog.mjs. Do not hand-edit.\nexport const n3GrammarDays21To90Raw = Object.freeze(${JSON.stringify(cards, null, 2)});\n`, "utf8");
  console.log(JSON.stringify({ output, cards: cards.length, fromDay: cards[0].day, toDay: cards.at(-1).day }, null, 2));
}

await main();
