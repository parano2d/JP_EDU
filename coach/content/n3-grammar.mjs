import { kanaToHangul, toHiragana } from "./reading-aids.mjs";
import { segmentRubyMarkup } from "./ruby-segmentation.mjs";
import { n3GrammarDays21To90Raw } from "./n3-grammar-days21-90.mjs";

const KST_COURSE_START = "2026-07-27";

export function grammarExampleReading(markup = "") {
  const particleAdjusted = String(markup)
    .replace(/(\]|[ァ-ヶー])は(?=[ぁ-んァ-ヶ一-龯々]|[、。！？,.]|$)/gu, "$1わ")
    .replace(/(\]|[ァ-ヶー])へ(?=[ぁ-んァ-ヶ一-龯々]|[、。！？,.]|$)/gu, "$1え");
  return toHiragana(particleAdjusted.replace(/([一-龯々]+)\[([^\]]+)\]/gu, "$2"));
}

export function grammarExampleKorean(markup = "") {
  return kanaToHangul(grammarExampleReading(markup)).replaceAll("、", ", ").replaceAll("。", "");
}

function addStudyDays(iso, offset) {
  const date = new Date(`${iso}T00:00:00Z`);
  let remaining = offset;
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    const day = date.getUTCDay();
    if (day >= 1 && day <= 5) remaining--;
  }
  return date.toISOString().slice(0, 10);
}

function reviewedGrammar(item) {
  const defaults = {
    accepted: [],
    constraint: "문장의 시제·주체·상황을 확인한다.",
    register: "회화와 일반 문장에서 사용",
    contrast: "문맥과 접속 형태가 비슷한 표현을 함께 구별한다.",
    commonError: "앞말의 활용과 필요한 조사를 함께 확인한다.",
    // 채팅 예문은 기본 예문의 복사본으로 채우지 않는다.
    // 친한 사이의 자연스러운 별도 문장을 검수한 카드에만 명시한다.
    chatExample: "",
    chatRuby: "",
    productionCue: item.exampleMeaning,
    productionAnswer: item.example,
    tags: [],
  };
  const value = { ...defaults, ...item };
  const exampleRuby = segmentRubyMarkup(value.exampleRuby);
  const chatRuby = segmentRubyMarkup(value.chatRuby);
  return {
    ...value,
    exampleRuby,
    chatRuby,
    exampleKorean: value.exampleKorean || grammarExampleKorean(exampleRuby),
    chatKorean: value.chatExample ? (value.chatKorean || grammarExampleKorean(chatRuby)) : "",
    chatMeaning: value.chatExample ? (value.chatMeaning || value.productionCue || value.exampleMeaning) : "",
    week: Math.floor((value.day - 1) / 5) + 1,
    due: addStudyDays(KST_COURSE_START, value.day - 1),
  };
}

export const reviewedGrammarCards = Object.freeze([
  reviewedGrammar({
    id: "grammar-w01-001", day: 1, form: "名詞＋です", front: "わたしは研究員（　）。", answer: "です",
    meaning: "~입니다", function: "명사를 정중하게 긍정 서술한다.", connection: "명사＋です",
    constraint: "보통체에서는 だ를 쓰며, 문장 전체의 정중도를 섞지 않는다.", contrast: "です(정중체) ↔ だ(보통체)", commonError: "명사 뒤에 ます를 붙이지 않는다.",
    example: "友達は会社員です。", exampleRuby: "友達[ともだち]は会社員[かいしゃいん]です。", exampleMeaning: "친구는 회사원입니다.",
    chatExample: "私は韓国の研究員だよ。", chatRuby: "私[わたし]は韓国[かんこく]の研究員[けんきゅういん]だよ。", chatMeaning: "나는 한국 연구원이야.",
    distractors: ["ます", "でした", "ではありません"], orderPieces: ["私は", "会社の", "研究員", "です"], orderAnswer: "私は会社の研究員です。",
    textCue: "はじめまして。キムと申します。私は会社の研究員（　）。よろしくお願いします。", textAnswer: "です", textOptions: ["です", "ます", "でした", "ありません"],
    productionCue: "저는 회사 연구원입니다.", productionAnswer: "私は会社の研究員です。", tags: ["copula", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w01-002", day: 1, form: "い形容詞＋くないです／くありません", front: "今日は忙しく（　）。", answer: "ないです", accepted: ["ありません"],
    meaning: "~하지 않습니다", function: "い형용사의 현재 부정을 정중하게 말한다.", connection: "忙しい→忙しくないです／忙しくありません",
    constraint: "ありません을 쓸 때도 앞의 い를 く로 바꾼다.", register: "ないです는 회화적, ありません은 조금 더 격식 있음",
    contrast: "忙しくないです ↔ 忙しくありません", commonError: "忙しいではありません ×, 忙しくありません ○",
    example: "この仕事は難しくないです。", exampleRuby: "この仕事[しごと]は難[むずか]しくないです。", exampleMeaning: "이 일은 어렵지 않습니다.",
    distractors: ["ありませんでした", "なかったです", "ではありません"], orderPieces: ["今日は", "あまり", "忙しく", "ないです"], orderAnswer: "今日はあまり忙しくないです。",
    textCue: "午前中に仕事を終えました。だから、午後はあまり忙しく（　）。", textAnswer: "ないです", textOptions: ["ないです", "なかったです", "ではありません", "ません"],
    productionCue: "오늘은 별로 바쁘지 않습니다.", productionAnswer: "今日はあまり忙しくないです。", tags: ["adjective", "negative", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w01-003", day: 2, form: "名詞・な形容詞＋でした", front: "昨日は休み（　）。", answer: "でした",
    meaning: "~이었습니다", function: "명사·な형용사를 정중한 과거 긍정으로 서술한다.", connection: "명사／な형용사 어간＋でした",
    constraint: "현재형 です와 과거형 でした를 시간 표현에 맞춘다.", contrast: "でした(과거 긍정) ↔ ではありませんでした(과거 부정)", commonError: "休みました는 ‘쉬었습니다’라는 동사 문장이므로 뜻이 달라진다.",
    example: "昨日は静かでした。", exampleRuby: "昨日[きのう]は静[しず]かでした。", exampleMeaning: "어제는 조용했습니다.",
    distractors: ["です", "ました", "だったです"], orderPieces: ["昨日は", "会社が", "休み", "でした"], orderAnswer: "昨日は会社が休みでした。",
    textCue: "今日は出勤日です。でも、昨日は会社が休み（　）。", textAnswer: "でした", textOptions: ["でした", "です", "ました", "ませんでした"],
    productionCue: "어제는 회사가 휴일이었습니다.", productionAnswer: "昨日は会社が休みでした。", tags: ["copula", "past", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w01-004", day: 2, form: "い形容詞＋かったです", front: "昨日は忙し（　）。", answer: "かったです",
    meaning: "~했습니다/~했습니다(형용사 과거)", function: "い형용사를 정중한 과거 긍정으로 만든다.", connection: "忙しい→忙しかったです",
    constraint: "마지막 い를 かったです로 바꾼다.", contrast: "忙しかったです ↔ 忙しくなかったです", commonError: "忙しいました ×, 忙しかったです ○",
    example: "昨日の仕事は忙しかったです。", exampleRuby: "昨日[きのう]の仕事[しごと]は忙[いそが]しかったです。", exampleMeaning: "어제 일은 바빴습니다.",
    distractors: ["いでした", "くでした", "くなかったです"], orderPieces: ["昨日の", "会議は", "とても", "長かったです"], orderAnswer: "昨日の会議はとても長かったです。",
    textCue: "今日の会議は短かったです。でも、昨日の会議はとても長（　）。", textAnswer: "かったです", textOptions: ["かったです", "いでした", "くないです", "くでした"],
    productionCue: "어제 회의는 매우 길었습니다.", productionAnswer: "昨日の会議はとても長かったです。", tags: ["adjective", "past", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w02-001", day: 3, form: "人＋に会う", front: "明日は友達（　）会います。", answer: "に",
    meaning: "~를 만나다", function: "会う의 상대를 조사 に로 표시한다.", connection: "사람＋に会う",
    constraint: "만나는 장소는 で, 상대는 に로 표시한다.", contrast: "友達に会う(상대) ↔ 駅で会う(장소)", commonError: "友達を会う ×",
    example: "駅で先生に会いました。", exampleRuby: "駅[えき]で先生[せんせい]に会[あ]いました。", exampleMeaning: "역에서 선생님을 만났습니다.",
    chatExample: "駅で先生に会ったよ。", chatRuby: "駅[えき]で先生[せんせい]に会[あ]ったよ。", chatMeaning: "역에서 선생님을 만났어.",
    distractors: ["を", "で", "へ"], orderPieces: ["明日", "駅で", "日本人の友達に", "会います"], orderAnswer: "明日駅で日本人の友達に会います。",
    textCue: "明日、駅へ行きます。そこで日本人の友達（　）会います。", textAnswer: "に", textOptions: ["に", "を", "で", "へ"],
    productionCue: "내일 역에서 일본인 친구를 만납니다.", productionAnswer: "明日駅で日本人の友達に会います。", tags: ["particle", "meeting", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w02-002", day: 3, form: "は（話題）／が（焦点）", front: "わたし（　）研究員です。", answer: "は",
    meaning: "~은/~는", function: "이미 정한 화제를 は로 제시한다.", connection: "명사＋は＋설명",
    constraint: "의문사에 대한 새 정보나 특정 주어의 초점에는 が가 자연스럽다.", contrast: "私は研究員です ↔ だれが来ますか。田中さんが来ます。", commonError: "모든 주어를 기계적으로 は로 표시하지 않는다.",
    example: "私は会社員です。", exampleRuby: "私[わたし]は会社員[かいしゃいん]です。", exampleMeaning: "저는 회사원입니다.",
    distractors: ["が", "を", "に"], orderPieces: ["私は", "韓国の", "会社員", "です"], orderAnswer: "私は韓国の会社員です。",
    textCue: "はじめまして。私（　）キムです。会社で研究をしています。", textAnswer: "は", textOptions: ["は", "が", "を", "に"],
    productionCue: "저는 한국 회사원입니다.", productionAnswer: "私は韓国の会社員です。", tags: ["particle", "topic", "contrast", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w02-003", day: 4, form: "目的地＋に／へ・手段＋で", front: "会社（　）電車（　）行きます。", answer: "に、で", accepted: ["へ、で"],
    meaning: "~에/~로, ~을 이용하여", function: "목적지에는 に·へ, 이동 수단에는 で를 쓴다.", connection: "장소＋に／へ＋수단＋で＋이동 동사",
    constraint: "빈칸 두 개를 앞에서부터 모두 답해야 한다.", contrast: "会社に行く(목적지) ↔ 電車で行く(수단)", commonError: "会社で行きます ×, 電車に行きます ×",
    example: "東京へ新幹線で行きます。", exampleRuby: "東京[とうきょう]へ新幹線[しんかんせん]で行[い]きます。", exampleMeaning: "도쿄에 신칸센으로 갑니다.",
    distractors: ["で、に", "を、へ", "から、まで"], orderPieces: ["毎朝", "会社へ", "電車で", "行きます"], orderAnswer: "毎朝会社へ電車で行きます。",
    textCue: "会社は家から遠いです。そのため、毎朝会社（　）電車（　）行きます。", textAnswer: "へ、で", textOptions: ["へ、で", "で、へ", "を、に", "から、まで"],
    productionCue: "매일 아침 회사에 전철로 갑니다.", productionAnswer: "毎朝会社へ電車で行きます。", tags: ["particle", "destination", "means", "multi-blank", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w02-004", day: 4, form: "起点＋から・終点＋まで", front: "九時（　）六時（　）働きます。", answer: "から、まで",
    meaning: "~부터 ~까지", function: "시간·장소의 시작점과 끝점을 나타낸다.", connection: "시작점＋から＋끝점＋まで",
    constraint: "빈칸 두 개를 순서대로 모두 답한다.", contrast: "から(시작) ↔ まで(끝)", commonError: "九時まで六時から처럼 순서를 바꾸지 않는다.",
    example: "月曜日から金曜日まで勉強します。", exampleRuby: "月曜日[げつようび]から金曜日[きんようび]まで勉強[べんきょう]します。", exampleMeaning: "월요일부터 금요일까지 공부합니다.",
    distractors: ["まで、から", "に、で", "と、に"], orderPieces: ["九時から", "六時まで", "会社で", "働きます"], orderAnswer: "九時から六時まで会社で働きます。",
    textCue: "勤務時間は九時に始まり、六時に終わります。九時（　）六時（　）働きます。", textAnswer: "から、まで", textOptions: ["から、まで", "まで、から", "に、で", "と、に"],
    productionCue: "9시부터 6시까지 회사에서 일합니다.", productionAnswer: "九時から六時まで会社で働きます。", tags: ["particle", "range", "multi-blank", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w03-001", day: 5, form: "動詞の普通形／丁寧形", front: "毎日、日本語を勉強（　）。", answer: "します",
    meaning: "공부합니다", function: "문장의 상대와 용도에 맞춰 보통형·정중형을 선택한다.", connection: "문장 종결: します／인용·수식 앞: する",
    constraint: "이 문제는 처음 만난 사람에게 말하는 정중한 대화 상황이다.", register: "します는 정중한 대화, する는 친근한 대화·인용·수식",
    contrast: "毎日勉強します ↔ 毎日勉強する人", commonError: "한 문장 안에서 특별한 이유 없이 です·ます체와 보통체를 섞지 않는다.",
    example: "毎日日本語を勉強します。", exampleRuby: "毎日[まいにち]日本語[にほんご]を勉強[べんきょう]します。", exampleMeaning: "매일 일본어를 공부합니다.",
    distractors: ["する", "して", "した"], orderPieces: ["私は", "毎日", "日本語を", "勉強します"], orderAnswer: "私は毎日日本語を勉強します。",
    textCue: "先生：毎日何をしていますか。学生：日本語を勉強（　）。", textAnswer: "します", textOptions: ["します", "する", "して", "した"],
    productionCue: "저는 매일 일본어를 공부합니다.", productionAnswer: "私は毎日日本語を勉強します。", tags: ["plain-form", "politeness", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w03-002", day: 5, form: "普通形＋と思う", front: "明日は雨が降る（　）思います。", answer: "と",
    meaning: "~라고 생각하다", function: "생각·판단의 내용을 と로 인용한다.", connection: "동사·い형용사 보통형＋と思う／명사·な형용사＋だと思う",
    constraint: "명사와 な형용사의 현재 긍정에는 보통체 だ가 필요하다.", contrast: "と思う(자신의 판단) ↔ と言う(발화 인용)", commonError: "雨が降りますと思います ×, 雨が降ると思います ○",
    example: "この問題は難しいと思います。", exampleRuby: "この問題[もんだい]は難[むずか]しいと思[おも]います。", exampleMeaning: "이 문제는 어렵다고 생각합니다.",
    distractors: ["を", "に", "が"], orderPieces: ["明日は", "雨が", "降ると", "思います"], orderAnswer: "明日は雨が降ると思います。",
    textCue: "天気予報では雨です。私も明日は雨が降る（　）思います。", textAnswer: "と", textOptions: ["と", "を", "に", "が"],
    productionCue: "내일은 비가 올 거라고 생각합니다.", productionAnswer: "明日は雨が降ると思います。", tags: ["quotation", "opinion", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w03-003", day: 6, form: "普通形＋と言う", front: "部長は『三時に始めます』（　）言いました。", answer: "と",
    meaning: "~라고 말하다", function: "직접·간접 발화의 내용을 と로 인용한다.", connection: "인용 내용＋と＋言う",
    constraint: "간접 인용에서는 인용절을 보통형으로 만드는 것이 기본이다.", contrast: "と思う(생각) ↔ と言う(발화)", commonError: "말한 사람은 は／が, 전달받은 사람은 に로 구별한다.",
    example: "友達は来ないと言いました。", exampleRuby: "友達[ともだち]は来[こ]ないと言[い]いました。", exampleMeaning: "친구는 오지 않는다고 말했습니다.",
    distractors: ["を", "に", "が"], orderPieces: ["部長は", "会議を", "三時に始めると", "言いました"], orderAnswer: "部長は会議を三時に始めると言いました。",
    textCue: "会議の時間が変わりました。部長は三時に始める（　）言いました。", textAnswer: "と", textOptions: ["と", "を", "に", "が"],
    productionCue: "부장은 회의를 3시에 시작한다고 말했습니다.", productionAnswer: "部長は会議を三時に始めると言いました。", tags: ["quotation", "speech", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w03-004", day: 6, form: "予定だ／つもりだ", front: "会社の予定表によると、来年日本へ行く（　）です。", answer: "予定",
    meaning: "~할 예정이다", function: "외부 일정표·계획으로 정해진 예정은 予定だ로 표현한다.", connection: "동사 사전형＋予定だ／명사＋の＋予定だ",
    constraint: "화자의 개인 의지를 강조할 때는 つもりだ가 자연스럽다.", contrast: "予定だ(정해진 일정) ↔ つもりだ(개인의 의지)", commonError: "문맥 없이 두 표현을 같은 뜻으로 처리하지 않는다.",
    example: "来月大阪へ出張する予定です。", exampleRuby: "来月[らいげつ]大阪[おおさか]へ出張[しゅっちょう]する予定[よてい]です。", exampleMeaning: "다음 달 오사카로 출장할 예정입니다.",
    distractors: ["つもり", "こと", "ため"], orderPieces: ["来月", "大阪へ", "出張する", "予定です"], orderAnswer: "来月大阪へ出張する予定です。",
    textCue: "会社の予定表に書いてあります。私は来月大阪へ出張する（　）です。", textAnswer: "予定", textOptions: ["予定", "つもり", "こと", "ため"],
    productionCue: "다음 달 오사카로 출장할 예정입니다.", productionAnswer: "来月大阪へ出張する予定です。", tags: ["plan", "intention", "contrast", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w04-001", day: 7, form: "辞書形＋ことができる", front: "日本語で話すことが（　）。", answer: "できます",
    meaning: "~할 수 있다", function: "행동의 가능·능력을 나타낸다.", connection: "동사 사전형＋ことができる",
    constraint: "가능형과 ことができる를 한 표현 안에 중복하지 않는다.", contrast: "話すことができる ↔ 話せる", commonError: "話せることができます처럼 가능을 중복하지 않는다.",
    example: "この店ではカードで払うことができます。", exampleRuby: "この店[みせ]ではカードで払[はら]うことができます。", exampleMeaning: "이 가게에서는 카드로 결제할 수 있습니다.",
    distractors: ["あります", "します", "なります"], orderPieces: ["この店では", "カードで", "払うことが", "できます"], orderAnswer: "この店ではカードで払うことができます。",
    textCue: "この店は現金だけではありません。カードで払うことが（　）。", textAnswer: "できます", textOptions: ["できます", "あります", "します", "なります"],
    productionCue: "이 가게에서는 카드로 결제할 수 있습니다.", productionAnswer: "この店ではカードで払うことができます。", tags: ["potential", "ability", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w04-002", day: 7, form: "た形＋ことがある", front: "日本に行ったことが（　）。", answer: "あります",
    meaning: "~한 적이 있다", function: "과거 경험의 유무를 말한다.", connection: "동사 た형＋ことがある",
    constraint: "특정한 한 번의 과거 사건보다 지금까지의 경험을 말할 때 쓴다.", contrast: "日本に行きました(특정 과거) ↔ 行ったことがあります(경험)", commonError: "行くことがあります는 ‘가끔 간다’라는 다른 뜻이 된다.",
    example: "温泉に入ったことがあります。", exampleRuby: "温泉[おんせん]に入[はい]ったことがあります。", exampleMeaning: "온천에 들어가 본 적이 있습니다.",
    distractors: ["できます", "います", "します"], orderPieces: ["私は", "日本の温泉に", "入ったことが", "あります"], orderAnswer: "私は日本の温泉に入ったことがあります。",
    textCue: "去年が初めてではありません。以前にも日本へ行ったことが（　）。", textAnswer: "あります", textOptions: ["あります", "できます", "います", "します"],
    productionCue: "저는 일본 온천에 들어가 본 적이 있습니다.", productionAnswer: "私は日本の温泉に入ったことがあります。", tags: ["experience", "past", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w04-003", day: 8, form: "たり～たりする", front: "週末は映画を見（　）、本を読ん（　）します。", answer: "たり、だり",
    meaning: "~하기도 하고 ~하기도 하다", function: "여러 행동 가운데 대표적인 예를 나열한다.", connection: "동사 た형＋り、동사 た형＋りする",
    constraint: "두 번째 동사도 た형에 り를 붙이며 마지막에 する를 둔다.", contrast: "て形 나열(순서·연결) ↔ たり～たり(대표 예시)", commonError: "見たり、読んたり ×; 読む→読んだ→読んだり ○",
    example: "休みの日は料理をしたり散歩したりします。", exampleRuby: "休[やす]みの日[ひ]は料理[りょうり]をしたり散歩[さんぽ]したりします。", exampleMeaning: "쉬는 날에는 요리를 하거나 산책을 하곤 합니다.",
    distractors: ["て、で", "たら、だら", "ながら、ながら"], orderPieces: ["休みの日は", "料理をしたり", "散歩したり", "します"], orderAnswer: "休みの日は料理をしたり散歩したりします。",
    textCue: "休日の過ごし方は毎週違います。映画を見（　）、本を読ん（　）します。", textAnswer: "たり、だり", textOptions: ["たり、だり", "て、で", "たら、だら", "ながら、ながら"],
    productionCue: "쉬는 날에는 요리를 하거나 산책을 하곤 합니다.", productionAnswer: "休みの日は料理をしたり散歩したりします。", tags: ["listing", "multi-blank", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-w04-004", day: 8, form: "てくれる", front: "先輩が私に日本語を教えて（　）。", answer: "くれました",
    meaning: "(나/내 편을 위해) ~해 주다", function: "다른 사람이 나나 내 편에게 베푼 행동을 표현한다.", connection: "주는 사람が＋받는 사람に＋동사て형＋くれる",
    constraint: "화자의 시점이 수혜자인 나·내 편에 있을 때 쓴다.", contrast: "てあげる(내가 남에게) ↔ てもらう(내가 받아서) ↔ てくれる(상대가 나에게)", commonError: "내가 받은 호의인데 あげる를 쓰지 않는다.",
    example: "先輩が日本語を教えてくれました。", exampleRuby: "先輩[せんぱい]が日本語[にほんご]を教[おし]えてくれました。", exampleMeaning: "선배가 일본어를 가르쳐 주었습니다.",
    distractors: ["あげました", "もらいました", "しました"], orderPieces: ["先輩が", "私に", "日本語を", "教えてくれました"], orderAnswer: "先輩が私に日本語を教えてくれました。",
    textCue: "分からない言葉がありました。すると、先輩が私に意味を説明して（　）。", textAnswer: "くれました", textOptions: ["くれました", "あげました", "もらいました", "しました"],
    productionCue: "선배가 저에게 일본어를 가르쳐 주었습니다.", productionAnswer: "先輩が私に日本語を教えてくれました。", tags: ["giving-receiving", "benefit", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-017", day: 9, form: "目的語＋を", front: "毎朝コーヒー（　）飲みます。", answer: "を",
    meaning: "~을/~를", function: "타동사의 직접 목적어를 표시한다.", connection: "명사＋を＋타동사", contrast: "コーヒーを飲む ↔ 店を出る(통과·이탈의 を)", commonError: "飲む의 대상을 が로 표시하지 않는다.",
    example: "会議の資料を作ります。", exampleRuby: "会議[かいぎ]の資料[しりょう]を作[つく]ります。", exampleMeaning: "회의 자료를 만듭니다.",
    distractors: ["が", "に", "で"], orderPieces: ["私は", "毎朝", "コーヒーを", "飲みます"], orderAnswer: "私は毎朝コーヒーを飲みます。",
    textCue: "朝は眠いので、会社でコーヒー（　）飲みます。", textAnswer: "を", textOptions: ["を", "が", "に", "で"], productionCue: "저는 매일 아침 커피를 마십니다.", productionAnswer: "私は毎朝コーヒーを飲みます。", tags: ["particle", "object", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-018", day: 9, form: "場所＋で／に", front: "会社（　）働きます。", answer: "で",
    meaning: "~에서/~에", function: "행동이 일어나는 장소는 で, 존재·도착 장소는 に로 표시한다.", connection: "장소＋で＋행동／장소＋に＋있다·도착하다", contrast: "会社で働く ↔ 会社にいる", commonError: "행동 장소와 존재 장소를 같은 조사로 처리하지 않는다.",
    example: "図書館で本を読みます。", exampleRuby: "図書館[としょかん]で本[ほん]を読[よ]みます。", exampleMeaning: "도서관에서 책을 읽습니다.",
    distractors: ["に", "を", "へ"], orderPieces: ["私は", "会社で", "毎日", "働きます"], orderAnswer: "私は会社で毎日働きます。",
    textCue: "私は会社員です。平日は会社（　）仕事をします。", textAnswer: "で", textOptions: ["で", "に", "を", "へ"], productionCue: "저는 회사에서 매일 일합니다.", productionAnswer: "私は会社で毎日働きます。", tags: ["particle", "location", "contrast", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-019", day: 10, form: "ある／いる", front: "机の上に本が（　）。", answer: "あります",
    meaning: "있다", function: "무생물의 존재에는 ある, 사람·동물에는 いる를 쓴다.", connection: "장소に＋대상が＋ある／いる", contrast: "本がある ↔ 人がいる", commonError: "사람에게 ある, 물건에 いる를 쓰지 않는다.",
    example: "会議室に部長がいます。", exampleRuby: "会議室[かいぎしつ]に部長[ぶちょう]がいます。", exampleMeaning: "회의실에 부장님이 계십니다.",
    distractors: ["います", "します", "なります"], orderPieces: ["机の上に", "新しい", "資料が", "あります"], orderAnswer: "机の上に新しい資料があります。",
    textCue: "資料を探しています。机の上に新しい資料が（　）。", textAnswer: "あります", textOptions: ["あります", "います", "します", "なります"], productionCue: "책상 위에 새 자료가 있습니다.", productionAnswer: "机の上に新しい資料があります。", tags: ["existence", "contrast", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-020", day: 10, form: "ている", front: "今、日本語を勉強して（　）。", answer: "います",
    meaning: "~하고 있다/~한 상태이다", function: "진행 중인 동작이나 결과 상태를 나타낸다.", connection: "동사 て형＋いる", constraint: "동사의 의미에 따라 진행과 결과 상태가 달라진다.", contrast: "勉強している(진행) ↔ 結婚している(결과 상태)", commonError: "한국어 ‘~고 있다’와 항상 일대일 대응한다고 생각하지 않는다.",
    example: "今、帰る準備をしています。", exampleRuby: "今[いま]、帰[かえ]る準備[じゅんび]をしています。", exampleMeaning: "지금 돌아갈 준비를 하고 있습니다.",
    distractors: ["あります", "なります", "しまいます"], orderPieces: ["今", "帰る", "準備を", "しています"], orderAnswer: "今帰る準備をしています。",
    textCue: "まだ会社です。今、帰る準備をして（　）。", textAnswer: "います", textOptions: ["います", "あります", "なります", "しまいます"], productionCue: "지금 돌아갈 준비를 하고 있습니다.", productionAnswer: "今帰る準備をしています。", tags: ["aspect", "state", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-021", day: 11, form: "形容詞の接続", front: "この部屋は静か（　）、きれいです。", answer: "で",
    meaning: "조용하고 깨끗하다", function: "な형용사·명사를 で로 연결하고 い형용사는 くて로 연결한다.", connection: "な형용사／명사＋で・い형용사＋くて", contrast: "静かで ↔ 広くて", commonError: "静かくて ×, 広いで ×",
    example: "このホテルは安くて便利です。", exampleRuby: "このホテルは安[やす]くて便利[べんり]です。", exampleMeaning: "이 호텔은 저렴하고 편리합니다.",
    distractors: ["くて", "に", "な"], orderPieces: ["この部屋は", "静かで", "とても", "きれいです"], orderAnswer: "この部屋は静かでとてもきれいです。",
    textCue: "この部屋は音がほとんどしません。それに掃除もしてあります。静か（　）、きれいです。", textAnswer: "で", textOptions: ["で", "くて", "に", "な"], productionCue: "이 방은 조용하고 매우 깨끗합니다.", productionAnswer: "この部屋は静かでとてもきれいです。", tags: ["adjective", "connection", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-022", day: 11, form: "普通形＋名詞（連体修飾）", front: "昨日買った（　）を読みます。", answer: "本",
    meaning: "어제 산 책", function: "명사 앞의 보통형 절로 그 명사를 수식한다.", connection: "동사 보통형＋명사", constraint: "수식절 안의 주어는 보통 が를 사용한다.", contrast: "昨日買った本 ↔ 昨日本を買いました", commonError: "買いました本 ×, 買った本 ○",
    example: "友達が送った写真を見ました。", exampleRuby: "友達[ともだち]が送[おく]った写真[しゃしん]を見[み]ました。", exampleMeaning: "친구가 보낸 사진을 봤습니다.",
    distractors: ["こと", "ものです", "ので"], orderPieces: ["友達が", "送った", "写真を", "見ました"], orderAnswer: "友達が送った写真を見ました。",
    textCue: "友達から写真が届きました。さっき友達が送った（　）を見ました。", textAnswer: "写真", textOptions: ["写真", "こと", "ので", "ため"], productionCue: "친구가 보낸 사진을 봤습니다.", productionAnswer: "友達が送った写真を見ました。", tags: ["relative-clause", "plain-form", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-023", day: 12, form: "普通形＋んです", front: "今日は少し遅れる（　）。", answer: "んです",
    meaning: "~인 것입니다/~거든요", function: "상황의 배경·이유를 설명하거나 설명을 요구한다.", connection: "보통형＋んです／명사·な형용사＋なんです", constraint: "단순 사실보다 설명의 뉘앙스가 필요한 상황에 쓴다.", contrast: "遅れます(사실 전달) ↔ 遅れるんです(사정 설명)", commonError: "명사·な형용사에 のです가 아니라 なのです를 쓴다.",
    example: "電車が遅れているんです。", exampleRuby: "電車[でんしゃ]が遅[おく]れているんです。", exampleMeaning: "전철이 지연되고 있거든요.",
    distractors: ["ことです", "ためです", "そうです"], orderPieces: ["電車が", "遅れて", "いるん", "です"], orderAnswer: "電車が遅れているんです。",
    textCue: "どうして遅れたんですか。― 電車が遅れていた（　）。", textAnswer: "んです", textOptions: ["んです", "ことです", "そうです", "ためです"], productionCue: "전철이 지연되고 있거든요.", productionAnswer: "電車が遅れているんです。", tags: ["explanation", "context", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-024", day: 12, form: "ので／から", front: "電車が遅れた（　）、少し遅刻しました。", answer: "ので",
    meaning: "~해서/~이므로", function: "상황을 비교적 객관적이고 부드러운 이유로 제시한다.", connection: "보통형＋ので／명사·な형용사＋なので", constraint: "명령·강한 주장에서는 から가 더 자연스러운 경우가 많다.", register: "ので는 부드럽고 설명적, から는 직접적이고 화자 판단이 강함", contrast: "ので(객관적·완곡) ↔ から(직접적 이유)", commonError: "静かだので ×, 静かなので ○",
    example: "体調が悪いので、今日は休みます。", exampleRuby: "体調[たいちょう]が悪[わる]いので、今日[きょう]は休[やす]みます。", exampleMeaning: "몸 상태가 좋지 않아서 오늘은 쉽니다.",
    distractors: ["のに", "ても", "ながら"], orderPieces: ["体調が", "悪いので", "今日は", "休みます"], orderAnswer: "体調が悪いので今日は休みます。",
    textCue: "上司への連絡です。『体調が悪い（　）、本日は休ませてください。』", textAnswer: "ので", textOptions: ["ので", "のに", "ても", "ながら"], productionCue: "몸 상태가 좋지 않아서 오늘은 쉽니다.", productionAnswer: "体調が悪いので今日は休みます。", tags: ["reason", "contrast", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-025", day: 13, form: "なければならない", front: "明日までに資料を出さ（　）。", answer: "なければなりません",
    meaning: "~해야 한다", function: "의무·필요를 나타낸다.", connection: "동사 ない형에서 い 제거＋ければならない", contrast: "なければならない(의무) ↔ なくてもいい(불필요)", commonError: "出さないければ ×, 出さなければ ○",
    example: "明日までに報告しなければなりません。", exampleRuby: "明日[あした]までに報告[ほうこく]しなければなりません。", exampleMeaning: "내일까지 보고해야 합니다.",
    distractors: ["なくてもいいです", "てはいけません", "てもいいです"], orderPieces: ["明日までに", "この資料を", "提出しなければ", "なりません"], orderAnswer: "明日までにこの資料を提出しなければなりません。",
    textCue: "締め切りは明日です。そのため、明日までに資料を提出し（　）。", textAnswer: "なければなりません", textOptions: ["なければなりません", "なくてもいいです", "てはいけません", "てもいいです"], productionCue: "내일까지 이 자료를 제출해야 합니다.", productionAnswer: "明日までにこの資料を提出しなければなりません。", tags: ["obligation", "conjugation", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-026", day: 13, form: "なくてもいい", front: "明日は来（　）。", answer: "なくてもいいです",
    meaning: "~하지 않아도 된다", function: "어떤 행동을 할 필요가 없음을 허용한다.", connection: "동사 ない형에서 い 제거＋くてもいい", contrast: "なくてもいい(불필요) ↔ なければならない(의무)", commonError: "‘하면 안 된다’가 아니라 ‘하지 않아도 괜찮다’라는 뜻이다.",
    example: "今日は残業しなくてもいいです。", exampleRuby: "今日[きょう]は残業[ざんぎょう]しなくてもいいです。", exampleMeaning: "오늘은 야근하지 않아도 됩니다.",
    distractors: ["なければなりません", "てはいけません", "ないでください"], orderPieces: ["今日は", "残業しなくても", "いい", "です"], orderAnswer: "今日は残業しなくてもいいです。",
    textCue: "仕事は全部終わりました。今日は残業し（　）。", textAnswer: "なくてもいいです", textOptions: ["なくてもいいです", "なければなりません", "てはいけません", "ないでください"], productionCue: "오늘은 야근하지 않아도 됩니다.", productionAnswer: "今日は残業しなくてもいいです。", tags: ["permission", "necessity", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-027", day: 14, form: "てはいけない", front: "ここで写真を撮っ（　）。", answer: "てはいけません",
    meaning: "~하면 안 된다", function: "금지된 행동을 나타낸다.", connection: "동사 て형＋はいけない", contrast: "てはいけない(금지) ↔ なくてもいい(불필요)", commonError: "てはいけない를 ‘하지 않아도 된다’로 해석하지 않는다.",
    example: "この部屋に入ってはいけません。", exampleRuby: "この部屋[へや]に入[はい]ってはいけません。", exampleMeaning: "이 방에 들어가면 안 됩니다.",
    distractors: ["てもいいです", "なくてもいいです", "なければなりません"], orderPieces: ["ここで", "写真を", "撮っては", "いけません"], orderAnswer: "ここで写真を撮ってはいけません。",
    textCue: "ここは撮影禁止です。写真を撮っ（　）。", textAnswer: "てはいけません", textOptions: ["てはいけません", "てもいいです", "なくてもいいです", "なければなりません"], productionCue: "여기에서 사진을 찍으면 안 됩니다.", productionAnswer: "ここで写真を撮ってはいけません。", tags: ["prohibition", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-028", day: 14, form: "てもいい", front: "このパソコンを使っ（　）。", answer: "てもいいです",
    meaning: "~해도 된다", function: "행동의 허가를 나타낸다.", connection: "동사 て형＋もいい", contrast: "てもいい(허가) ↔ てはいけない(금지)", commonError: "허락을 구할 때는 てもいいですか처럼 질문형을 쓴다.",
    example: "ここに座ってもいいですか。", exampleRuby: "ここに座[すわ]ってもいいですか。", exampleMeaning: "여기에 앉아도 됩니까?",
    distractors: ["てはいけません", "なければなりません", "なくてもいいです"], orderPieces: ["このパソコンを", "使っても", "いい", "ですか"], orderAnswer: "このパソコンを使ってもいいですか。",
    textCue: "空いているパソコンがあります。先生に『これを使っ（　）』と聞きました。", textAnswer: "てもいいですか", textOptions: ["てもいいですか", "てはいけませんか", "なければなりませんか", "なくてもいいですか"], productionCue: "이 컴퓨터를 사용해도 됩니까?", productionAnswer: "このパソコンを使ってもいいですか。", tags: ["permission", "request", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-029", day: 15, form: "たら", front: "会社に着い（　）、連絡します。", answer: "たら",
    meaning: "~하면/~했을 때", function: "어떤 조건이나 선행 동작이 성립한 뒤의 일을 말한다.", connection: "동사 た형＋ら", constraint: "뒤 문장에 의지·명령·요청을 둘 수 있다.", contrast: "たら(개별 조건·완료 후) ↔ と(자동 결과·습관)", commonError: "着きたら ×, 着いたら ○",
    example: "会社に着いたら連絡します。", exampleRuby: "会社[かいしゃ]に着[つ]いたら連絡[れんらく]します。", exampleMeaning: "회사에 도착하면 연락하겠습니다.",
    distractors: ["なら", "と", "ので"], orderPieces: ["会社に", "着いたら", "すぐ", "連絡します"], orderAnswer: "会社に着いたらすぐ連絡します。",
    textCue: "今、会社へ向かっています。会社に着い（　）、すぐ連絡します。", textAnswer: "たら", textOptions: ["たら", "なら", "と", "ので"], productionCue: "회사에 도착하면 바로 연락하겠습니다.", productionAnswer: "会社に着いたらすぐ連絡します。", tags: ["conditional", "sequence", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-030", day: 15, form: "辞書形＋と", front: "このボタンを押す（　）、画面が開きます。", answer: "と",
    meaning: "~하면 (자동으로)", function: "항상 일어나는 결과·기계 작동·습관을 나타낸다.", connection: "동사 사전형＋と", constraint: "뒤에 화자의 의지·명령·요청을 두지 않는 것이 기본이다.", contrast: "と(자동·필연 결과) ↔ たら(개별 조건·의지 가능)", commonError: "春になると旅行したいです처럼 뒤에 의지를 직접 두지 않는다.",
    example: "春になると花が咲きます。", exampleRuby: "春[はる]になると花[はな]が咲[さ]きます。", exampleMeaning: "봄이 되면 꽃이 핍니다.",
    distractors: ["たら", "なら", "ので"], orderPieces: ["このボタンを", "押すと", "画面が", "開きます"], orderAnswer: "このボタンを押すと画面が開きます。",
    textCue: "これは自動ドアです。前に立つ（　）、ドアが開きます。", textAnswer: "と", textOptions: ["と", "たら", "なら", "ので"], productionCue: "이 버튼을 누르면 화면이 열립니다.", productionAnswer: "このボタンを押すと画面が開きます。", tags: ["conditional", "automatic-result", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-031", day: 16, form: "なら", front: "日本へ行く（　）、京都にも行ってみてください。", answer: "なら",
    meaning: "~라면", function: "상대가 제시한 정보나 가정을 받아 조언·판단한다.", connection: "보통형＋なら／명사＋なら", contrast: "なら(제시된 화제에 반응) ↔ たら(조건 성립 후)", commonError: "시간 순서가 반드시 ‘앞 절→뒤 절’은 아니다.",
    example: "パソコンを買うなら、この店がいいです。", exampleRuby: "パソコンを買[か]うなら、この店[みせ]がいいです。", exampleMeaning: "PC를 산다면 이 가게가 좋습니다.",
    distractors: ["たら", "と", "ので"], orderPieces: ["日本へ", "行くなら", "京都にも", "行ってみてください"], orderAnswer: "日本へ行くなら京都にも行ってみてください。",
    textCue: "友達：来年、日本へ旅行します。私：日本へ行く（　）、京都もおすすめです。", textAnswer: "なら", textOptions: ["なら", "たら", "と", "ので"], productionCue: "일본에 간다면 교토에도 가 보세요.", productionAnswer: "日本へ行くなら京都にも行ってみてください。", tags: ["conditional", "advice", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-032", day: 16, form: "ば", front: "急げ（　）、会議に間に合います。", answer: "ば",
    meaning: "~하면", function: "일반적인 조건과 그에 따른 결과를 논리적으로 제시한다.", connection: "동사 ば형／い형용사 ければ", constraint: "앞 절이 의지 동작일 때 뒤 절의 명령·의지는 제한되는 경우가 있다.", contrast: "ば(조건의 논리 관계) ↔ たら(개별 상황)", commonError: "急ぐば ×, 急げば ○",
    example: "毎日練習すれば上手になります。", exampleRuby: "毎日[まいにち]練習[れんしゅう]すれば上手[じょうず]になります。", exampleMeaning: "매일 연습하면 능숙해집니다.",
    distractors: ["たら", "なら", "ても"], orderPieces: ["今すぐ", "急げば", "会議に", "間に合います"], orderAnswer: "今すぐ急げば会議に間に合います。",
    textCue: "会議まであと十分あります。今すぐ急げ（　）、間に合います。", textAnswer: "ば", textOptions: ["ば", "たら", "なら", "ても"], productionCue: "지금 바로 서두르면 회의에 늦지 않습니다.", productionAnswer: "今すぐ急げば会議に間に合います。", tags: ["conditional", "conjugation", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-033", day: 17, form: "可能形", front: "日本語で話すことができます。＝日本語で（　）。", answer: "話せます",
    meaning: "말할 수 있습니다", function: "동사의 가능형으로 능력·가능을 간결하게 나타낸다.", connection: "五段: u→eる／一段: る→られる／する→できる／来る→来られる", contrast: "話せる ↔ 話すことができる", commonError: "話す→話せる이며 話される와 혼동하지 않는다.",
    example: "この店ではカードで払えます。", exampleRuby: "この店[みせ]ではカードで払[はら]えます。", exampleMeaning: "이 가게에서는 카드로 결제할 수 있습니다.",
    distractors: ["話します", "話されます", "話させます"], orderPieces: ["私は", "少し", "日本語が", "話せます"], orderAnswer: "私は少し日本語が話せます。",
    textCue: "一年勉強しました。今は少し日本語が（　）。", textAnswer: "話せます", textOptions: ["話せます", "話します", "話されます", "話させます"], productionCue: "저는 일본어를 조금 말할 수 있습니다.", productionAnswer: "私は少し日本語が話せます。", tags: ["potential", "conjugation", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-034", day: 17, form: "受身形", front: "私は先生にほめ（　）。", answer: "られました",
    meaning: "~을 받다/~되다", function: "행동을 받는 쪽을 주어로 나타낸다.", connection: "五段: aれる／一段: る→られる／する→される", contrast: "先生が私をほめた ↔ 私は先生にほめられた", commonError: "행위자는 보통 に로 표시한다.",
    example: "私は部長にほめられました。", exampleRuby: "私[わたし]は部長[ぶちょう]にほめられました。", exampleMeaning: "저는 부장님께 칭찬받았습니다.",
    distractors: ["させました", "りました", "ました"], orderPieces: ["私は", "部長に", "仕事を", "ほめられました"], orderAnswer: "私は部長に仕事をほめられました。",
    textCue: "仕事がうまくできました。その結果、私は部長に（　）。", textAnswer: "ほめられました", textOptions: ["ほめられました", "ほめさせました", "ほめました", "ほめていました"], productionCue: "저는 부장님께 일로 칭찬받았습니다.", productionAnswer: "私は部長に仕事をほめられました。", tags: ["passive", "conjugation", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-035", day: 18, form: "使役形", front: "先生は学生に作文を書か（　）。", answer: "せました",
    meaning: "~하게 하다", function: "누군가에게 어떤 행동을 시키거나 허용한다.", connection: "五段: aせる／一段: る→させる／する→させる", contrast: "書かせる(쓰게 하다) ↔ 書かれる(쓰임/당하다)", commonError: "자동사·타동사와 행동자의 조사를 함께 확인한다.",
    example: "部長は私に資料を作らせました。", exampleRuby: "部長[ぶちょう]は私[わたし]に資料[しりょう]を作[つく]らせました。", exampleMeaning: "부장은 저에게 자료를 만들게 했습니다.",
    distractors: ["れました", "せられました", "しました"], orderPieces: ["部長は", "私に", "資料を", "作らせました"], orderAnswer: "部長は私に資料を作らせました。",
    textCue: "新人の練習のためです。部長は新人に資料を作ら（　）。", textAnswer: "せました", textOptions: ["せました", "れました", "せられました", "しました"], productionCue: "부장은 저에게 자료를 만들게 했습니다.", productionAnswer: "部長は私に資料を作らせました。", tags: ["causative", "conjugation", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-036", day: 18, form: "使役受身形", front: "私は部長に残業さ（　）。", answer: "せられました",
    meaning: "억지로 ~하게 되다", function: "다른 사람의 지시로 원하지 않는 행동을 하게 된 경험을 나타낸다.", connection: "사역형＋られる／五段 축약형 される 가능", contrast: "残業させる(시키다) ↔ 残業させられる(시키는 대로 하게 되다)", commonError: "사역과 수동의 주체 관계를 반대로 해석하지 않는다.",
    example: "私は部長に残業させられました。", exampleRuby: "私[わたし]は部長[ぶちょう]に残業[ざんぎょう]させられました。", exampleMeaning: "저는 부장 때문에 억지로 야근하게 되었습니다.",
    distractors: ["せました", "られました", "しました"], orderPieces: ["私は", "部長に", "遅くまで", "残業させられました"], orderAnswer: "私は部長に遅くまで残業させられました。",
    textCue: "帰りたかったのですが、部長の指示でした。私は遅くまで残業さ（　）。", textAnswer: "せられました", textOptions: ["せられました", "せました", "られました", "しました"], productionCue: "저는 부장 때문에 늦게까지 야근하게 되었습니다.", productionAnswer: "私は部長に遅くまで残業させられました。", tags: ["causative-passive", "conjugation", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-037", day: 19, form: "てあげる", front: "私は後輩に使い方を説明して（　）。", answer: "あげました",
    meaning: "~해 주다", function: "내가 다른 사람을 위해 한 행동을 나타낸다.", connection: "주는 사람は＋받는 사람に＋동사て형＋あげる", constraint: "윗사람에게 직접 쓰면 생색내는 느낌이 날 수 있어 주의한다.", contrast: "てあげる(내가 남에게) ↔ てくれる(남이 나에게)", commonError: "수혜 방향을 반대로 해석하지 않는다.",
    example: "私は後輩に資料を送ってあげました。", exampleRuby: "私[わたし]は後輩[こうはい]に資料[しりょう]を送[おく]ってあげました。", exampleMeaning: "저는 후배에게 자료를 보내 주었습니다.",
    distractors: ["くれました", "もらいました", "しまいました"], orderPieces: ["私は", "後輩に", "使い方を", "説明してあげました"], orderAnswer: "私は後輩に使い方を説明してあげました。",
    textCue: "後輩が困っていました。そこで私は使い方を説明して（　）。", textAnswer: "あげました", textOptions: ["あげました", "くれました", "もらいました", "しまいました"], productionCue: "저는 후배에게 사용법을 설명해 주었습니다.", productionAnswer: "私は後輩に使い方を説明してあげました。", tags: ["giving-receiving", "benefit", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-038", day: 19, form: "てもらう", front: "私は先輩に日本語を教えて（　）。", answer: "もらいました",
    meaning: "~해 주는 것을 받다", function: "내가 다른 사람에게 도움을 받아 이익을 얻었음을 나타낸다.", connection: "받는 사람は＋주는 사람に／から＋동사て형＋もらう", contrast: "てもらう(받는 쪽 시점) ↔ てくれる(주는 쪽이 주어)", commonError: "先輩が主어라면 くれる, 私が 주어라면 もらう를 쓴다.",
    example: "私は先輩に資料を確認してもらいました。", exampleRuby: "私[わたし]は先輩[せんぱい]に資料[しりょう]を確認[かくにん]してもらいました。", exampleMeaning: "저는 선배에게 자료를 확인받았습니다.",
    distractors: ["くれました", "あげました", "しまいました"], orderPieces: ["私は", "先輩に", "資料を", "確認してもらいました"], orderAnswer: "私は先輩に資料を確認してもらいました。",
    textCue: "提出前に不安だったので、私は先輩に資料を確認して（　）。", textAnswer: "もらいました", textOptions: ["もらいました", "くれました", "あげました", "しまいました"], productionCue: "저는 선배에게 자료를 확인받았습니다.", productionAnswer: "私は先輩に資料を確認してもらいました。", tags: ["giving-receiving", "benefit", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-039", day: 20, form: "ておく", front: "会議の前に資料を印刷して（　）。", answer: "おきます",
    meaning: "미리 ~해 두다", function: "나중을 위한 준비나 현재 상태의 유지를 나타낸다.", connection: "동사 て형＋おく", contrast: "ておく(준비) ↔ てある(의도한 결과 상태)", commonError: "회화 축약 とく는 알아두되 엄격 테스트에서는 기본형을 먼저 익힌다.",
    example: "出かける前に切符を買っておきます。", exampleRuby: "出[で]かける前[まえ]に切符[きっぷ]を買[か]っておきます。", exampleMeaning: "외출하기 전에 표를 미리 사 둡니다.",
    distractors: ["あります", "しまいます", "みます"], orderPieces: ["会議の前に", "必要な資料を", "印刷して", "おきます"], orderAnswer: "会議の前に必要な資料を印刷しておきます。",
    textCue: "会議は明日の朝です。今日のうちに必要な資料を印刷して（　）。", textAnswer: "おきます", textOptions: ["おきます", "あります", "しまいます", "みます"], productionCue: "회의 전에 필요한 자료를 인쇄해 두겠습니다.", productionAnswer: "会議の前に必要な資料を印刷しておきます。", tags: ["preparation", "aspect", "foundation"],
  }),
  reviewedGrammar({
    id: "grammar-foundation-040", day: 20, form: "てしまう", front: "大切なファイルを消して（　）。", answer: "しまいました",
    meaning: "완전히 ~하다/~해 버리다", function: "행동의 완료 또는 유감스러운 결과를 나타낸다.", connection: "동사 て형＋しまう", contrast: "てしまう(완료·유감) ↔ ておく(준비)", commonError: "문맥에 따라 단순 완료와 유감의 뉘앙스를 구별한다.",
    example: "電車に傘を忘れてしまいました。", exampleRuby: "電車[でんしゃ]に傘[かさ]を忘[わす]れてしまいました。", exampleMeaning: "전철에 우산을 두고 내려 버렸습니다.",
    distractors: ["おきました", "ありました", "みました"], orderPieces: ["大切な", "ファイルを", "消して", "しまいました"], orderAnswer: "大切なファイルを消してしまいました。",
    textCue: "操作を間違えました。そのため、大切なファイルを消して（　）。", textAnswer: "しまいました", textOptions: ["しまいました", "おきました", "ありました", "みました"], productionCue: "중요한 파일을 지워 버렸습니다.", productionAnswer: "大切なファイルを消してしまいました。", tags: ["completion", "regret", "foundation"],
  }),
  ...n3GrammarDays21To90Raw.map((card) => reviewedGrammar(card)),
]);

const roadmapGroups = Object.freeze([
  { phase: "N4 기반 복구", family: "기초 활용·조사", items: reviewedGrammarCards.slice(0, 40).map((card) => card.form) },
  { phase: "N3 핵심", family: "시간·상태", items: ["～ところだ", "～たばかり", "～最中だ", "～うちに", "～間／間に", "～て以来", "～てからでないと", "～につれて", "～にしたがって", "～たびに", "～ついでに", "～かける", "～続ける", "～終わる", "～始める"] },
  { phase: "N3 핵심", family: "이유·대조·양보", items: ["～ため（に）", "～おかげで", "～せいで", "～のに", "～にもかかわらず", "～くせに", "～ながら（逆接）", "～ても", "～としても", "～わりに", "～一方で", "～反面", "～代わりに", "～ばかりでなく", "～だけでなく"] },
  { phase: "N3 핵심", family: "목적·결정·변화", items: ["～ために（目的）", "～ように（目的）", "～ようにする", "～ようになる", "～ことにする", "～ことになる", "～ことになっている", "～ことにしている", "～つもりだ", "～予定だ", "～ことを決める", "～ようとする", "～に行く／来る", "～にする", "～になる"] },
  { phase: "N3 핵심", family: "추측·전문·양태", items: ["～そうだ（様態）", "～そうだ（伝聞）", "～ようだ", "～みたいだ", "～らしい", "～はずだ", "～はずがない", "～かもしれない", "～に違いない", "～だろう／でしょう", "～ような気がする", "～ということだ", "～とのことだ", "～とか", "～っぽい"] },
  { phase: "N3 핵심", family: "정도·비교·제한", items: ["～ほど", "～くらい／ぐらい", "～ば～ほど", "～ほど～ない", "～に比べて", "～に対して", "～の中で", "～しか～ない（限定）", "～だけ", "～ばかり", "～さえ", "～こそ", "～まで", "～なんて", "～に限る"] },
  { phase: "N3 핵심", family: "관계·부가·대상", items: ["～について", "～に関して", "～に対する", "～による", "～によって", "～によると", "～を通じて", "～を中心に", "～をはじめ", "～にとって", "～として", "～において", "～に向けて", "～に合わせて", "～に基づいて"] },
  { phase: "N3 핵심", family: "담화·전환", items: ["～という", "～といえば", "～というより", "～といっても", "～とおり（に）", "～まま", "～ずに", "～ないで", "～にかわって／～にかわり", "～に加えて"] },
  { phase: "대조·응용", family: "판단·실용 확장", items: ["～べきだ", "～べきではない", "～わけだ", "～わけではない", "～わけがない", "～わけにはいかない", "～ことはない", "～しかない（他に方法なし）", "～に決まっている", "～ものだ", "～ものではない", "～ことだ", "～ことか", "～ないことはない", "～というものだ", "～ことから", "～ことによって", "～ことなく", "～ない限り", "～限り", "～にしては", "～にしても", "～ように言う", "～ように頼む", "～てほしい", "～てもらいたい", "～させてください", "～させてもらう", "～ていただく", "～てくださる", "～ていただけませんか", "～ないでください", "～なくちゃ／なきゃ", "～てはいられない", "～てばかりいる", "～ばかりだ", "～一方だ", "～恐れがある", "～可能性がある", "～場合は"] },
]);

export const grammarRoadmap = Object.freeze(roadmapGroups.flatMap((group) => group.items.map((form, index) => ({
  phase: group.phase,
  family: group.family,
  form,
  sequence: index + 1,
}))));

export const grammarMasteryTarget = 180;

function hasAllFields(card, keys) {
  return keys.every((key) => card[key] !== undefined && card[key] !== null && card[key] !== "");
}

export function validateGrammarCurriculum(cards = reviewedGrammarCards, roadmap = grammarRoadmap) {
  const errors = [];
  const ids = new Set();
  const required = [
    "id", "day", "form", "front", "answer", "meaning", "function", "connection", "constraint", "register", "contrast", "commonError",
    "example", "exampleRuby", "exampleKorean", "exampleMeaning", "productionCue", "productionAnswer", "orderAnswer", "textCue", "textAnswer",
  ];
  for (const card of cards) {
    if (ids.has(card.id)) errors.push(`${card.id}: duplicate id`);
    ids.add(card.id);
    if (!hasAllFields(card, required)) errors.push(`${card.id}: required teaching or test field missing`);
    if (!Array.isArray(card.distractors) || card.distractors.length < 3) errors.push(`${card.id}: requires 3 curated distractors`);
    if (!Array.isArray(card.orderPieces) || card.orderPieces.length !== 4) errors.push(`${card.id}: requires 4 sentence-order pieces`);
    if (!Array.isArray(card.textOptions) || card.textOptions.length !== 4 || !card.textOptions.includes(card.textAnswer)) errors.push(`${card.id}: invalid text grammar options`);
    if (!/^grammar-/u.test(card.id)) errors.push(`${card.id}: invalid grammar id`);
    if (card.day < 1 || card.day > 90) errors.push(`${card.id}: reviewed grammar day must be 1-90`);
  }
  if (cards.length !== grammarMasteryTarget) errors.push(`expected ${grammarMasteryTarget} reviewed grammar cards, got ${cards.length}`);
  if (roadmap.length !== grammarMasteryTarget) errors.push(`expected ${grammarMasteryTarget} roadmap points, got ${roadmap.length}`);
  return { ok: errors.length === 0, errors, reviewed: cards.length, roadmap: roadmap.length };
}

export const grammarValidation = Object.freeze(validateGrammarCurriculum());
if (!grammarValidation.ok) throw new Error(grammarValidation.errors.join("\n"));

function line(label, value) {
  return value === undefined || value === null || value === "" ? null : `${label}: ${value}`;
}

export function grammarBack(card) {
  return [
    line("문형", card.form),
    line("뜻", card.meaning),
    line("기능", card.function),
    line("접속", card.connection),
    line("제약", card.constraint),
    line("사용 상황", card.register),
    line("대조", card.contrast),
    line("대표 오류", card.commonError),
    line("예문", card.example),
    line("예문 요미가나", card.exampleRuby),
    line("예문 한글 발음", card.exampleKorean),
    line("예문 뜻", card.exampleMeaning),
    line("채팅 예문", card.chatExample),
    line("채팅 요미가나", card.chatRuby),
    line("채팅 한글 발음", card.chatKorean),
    line("채팅 예문 뜻", card.chatMeaning),
    line("정답", card.answer),
    line("허용 정답", card.accepted.join("｜")),
    line("오답 선지", card.distractors.join("｜")),
    line("배열 조각", card.orderPieces.join("｜")),
    line("배열 정답", card.orderAnswer),
    line("텍스트 문제", card.textCue),
    line("텍스트 정답", card.textAnswer),
    line("텍스트 선지", card.textOptions.join("｜")),
    line("산출 지시", card.productionCue),
    line("산출 정답", card.productionAnswer),
  ].filter(Boolean).join("\n");
}
