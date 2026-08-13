import { vocabularyReadingAids } from "./reading-aids.mjs";
import { vocabularyConjugation } from "./conjugation-aids.mjs";
import { n3Vocabulary } from "./n3-vocabulary.mjs";
import { n3Kanji, validateKanjiCurriculum } from "./n3-kanji.mjs";
import { masteryTargets, validateVocabularyCurriculum } from "./n3-content-policy.mjs";
import { grammarBack, grammarExampleKorean, grammarMasteryTarget, grammarValidation, reviewedGrammarCards } from "./n3-grammar.mjs";
import { vocabularyReadingLayouts } from "./vocabulary-reading-layouts.mjs";
import { reviewedVocabularyExampleMeanings } from "./reviewed-example-meanings.mjs";

const courseStart = "2026-07-27";

const legacyVocabulary = {
  1: [
    ["コンピューター", "コンピューター", "컴퓨터", "コンピューターを使います。"],
    ["メッセージ", "メッセージ", "메시지", "友達にメッセージを送ります。"],
    ["スケジュール", "スケジュール", "일정", "今週のスケジュールを確認します。"],
    ["約束", "やくそく", "약속", "友達と約束があります。"],
    ["確認", "かくにん", "확인", "時間を確認してください。"],
    ["スマートフォン", "スマートフォン", "스마트폰", "スマートフォンで地図を見ます。"],
    ["アプリ", "アプリ", "앱", "日本語のアプリを開きます。"],
    ["インターネット", "インターネット", "인터넷", "インターネットで調べます。"],
    ["メール", "メール", "메일", "会社にメールを送ります。"],
    ["パソコン", "パソコン", "PC, 개인용 컴퓨터", "パソコンにファイルを保存します。"],
    ["テレビ", "テレビ", "텔레비전", "夜、テレビを見ます。"],
    ["ラジオ", "ラジオ", "라디오", "朝、ラジオを聞きます。"],
    ["コピー", "コピー", "복사, 복사본", "資料をコピーします。"],
    ["プリンター", "プリンター", "프린터", "プリンターで印刷します。"],
    ["ファイル", "ファイル", "파일", "このファイルを開いてください。"],
    ["データ", "データ", "데이터", "データを確認します。"],
    ["パスワード", "パスワード", "비밀번호", "パスワードを入力します。"],
    ["カレンダー", "カレンダー", "달력", "カレンダーに予定を書きます。"],
    ["ノート", "ノート", "노트", "ノートに単語を書きます。"],
    ["ペン", "ペン", "펜", "青いペンを使います。"],
    ["テーブル", "テーブル", "테이블", "テーブルの上に本があります。"],
    ["ソファ", "ソファ", "소파", "ソファに座ります。"],
    ["ベッド", "ベッド", "침대", "十一時にベッドに入ります。"],
    ["シャワー", "シャワー", "샤워", "朝、シャワーを浴びます。"],
    ["タオル", "タオル", "수건", "新しいタオルを使います。"],
    ["コーヒー", "コーヒー", "커피", "毎朝コーヒーを飲みます。"],
    ["ジュース", "ジュース", "주스", "オレンジジュースをください。"],
    ["パン", "パン", "빵", "朝ご飯にパンを食べます。"],
    ["サラダ", "サラダ", "샐러드", "サラダを一つ注文します。"],
    ["スーパー", "スーパー", "슈퍼마켓", "スーパーで野菜を買います。"],
    ["コンビニ", "コンビニ", "편의점", "駅前のコンビニに寄ります。"],
    ["レストラン", "レストラン", "식당, 레스토랑", "このレストランは人気があります。"],
    ["ホテル", "ホテル", "호텔", "駅の近くのホテルに泊まります。"],
    ["エレベーター", "エレベーター", "엘리베이터", "エレベーターで五階へ行きます。"],
    ["エスカレーター", "エスカレーター", "에스컬레이터", "エスカレーターを上がります。"],
    ["タクシー", "タクシー", "택시", "駅までタクシーで行きます。"],
    ["チケット", "チケット", "티켓", "映画のチケットを買いました。"],
    ["カード", "カード", "카드", "カードで払えますか。"],
    ["プレゼント", "プレゼント", "선물", "友達にプレゼントをあげます。"],
    ["カメラ", "カメラ", "카메라", "このカメラで写真を撮ります。"],
  ],
  2: [
    ["時間", "じかん", "시간", "時間があるときに復習します。"],
    ["予定", "よてい", "예정", "明日の予定を教えてください。"],
    ["駅", "えき", "역", "駅で友達に会います。"],
    ["電車", "でんしゃ", "전철", "電車で会社へ行きます。"],
    ["地下鉄", "ちかてつ", "지하철", "地下鉄に乗り換えます。"],
    ["新幹線", "しんかんせん", "신칸센", "新幹線で大阪へ行きます。"],
    ["バス停", "バスてい", "버스 정류장", "バス停で十分待ちました。"],
    ["空港", "くうこう", "공항", "空港に二時間前に着きました。"],
    ["切符", "きっぷ", "표", "駅で切符を買います。"],
    ["乗り場", "のりば", "승강장, 타는 곳", "三番乗り場で待ってください。"],
    ["改札", "かいさつ", "개찰구", "改札の前で会いましょう。"],
    ["出口", "でぐち", "출구", "二番出口から出ます。"],
    ["入口", "いりぐち", "입구", "入口はあちらです。"],
    ["右", "みぎ", "오른쪽", "次の角を右に曲がります。"],
    ["左", "ひだり", "왼쪽", "銀行は駅の左にあります。"],
    ["まっすぐ", "まっすぐ", "똑바로", "この道をまっすぐ行ってください。"],
    ["曲がる", "まがる", "돌다, 굽다", "信号を左に曲がります。"],
    ["渡る", "わたる", "건너다", "横断歩道を渡ります。"],
    ["着く", "つく", "도착하다", "会社に九時に着きます。"],
    ["出発", "しゅっぱつ", "출발", "電車は八時に出発します。"],
    ["到着", "とうちゃく", "도착", "到着時間を確認します。"],
    ["遅れる", "おくれる", "늦다", "電車が十分遅れています。"],
    ["間に合う", "まにあう", "시간에 맞다", "急げば会議に間に合います。"],
    ["乗る", "のる", "타다", "駅で電車に乗ります。"],
    ["降りる", "おりる", "내리다", "次の駅で降ります。"],
    ["乗り換える", "のりかえる", "갈아타다", "東京駅で新幹線に乗り換えます。"],
    ["通る", "とおる", "지나다", "毎朝この道を通ります。"],
    ["道", "みち", "길", "駅までの道を聞きます。"],
    ["交差点", "こうさてん", "교차로", "二つ目の交差点を右に曲がります。"],
    ["信号", "しんごう", "신호등", "信号が青になりました。"],
    ["地図", "ちず", "지도", "地図で場所を確認します。"],
    ["近く", "ちかく", "근처", "会社の近くで昼ご飯を食べます。"],
    ["向こう", "むこう", "저쪽, 건너편", "銀行は道の向こうにあります。"],
    ["隣", "となり", "옆", "コンビニはホテルの隣です。"],
    ["前", "まえ", "앞, 전", "駅の前で待っています。"],
    ["後ろ", "うしろ", "뒤", "私の後ろに並んでください。"],
    ["東", "ひがし", "동쪽", "駅の東口から出ます。"],
    ["西", "にし", "서쪽", "町の西に山があります。"],
    ["南", "みなみ", "남쪽", "南へ十分歩きます。"],
    ["北", "きた", "북쪽", "北海道は日本の北にあります。"],
  ],
  3: [
    ["会社", "かいしゃ", "회사", "会社で日本語を使います。"],
    ["仕事", "しごと", "일, 업무", "今日の仕事は六時に終わります。"],
    ["会議", "かいぎ", "회의", "午後に会議があります。"],
    ["資料", "しりょう", "자료", "会議の資料を作ります。"],
    ["書類", "しょるい", "서류", "この書類に名前を書いてください。"],
    ["連絡", "れんらく", "연락", "会社に着いたら連絡します。"],
    ["報告", "ほうこく", "보고", "結果を部長に報告します。"],
    ["相談", "そうだん", "상담, 상의", "同僚に相談してみます。"],
    ["受付", "うけつけ", "접수처", "受付で名前を伝えます。"],
    ["部長", "ぶちょう", "부장", "部長は会議中です。"],
    ["同僚", "どうりょう", "동료", "同僚と昼ご飯を食べます。"],
    ["出勤", "しゅっきん", "출근", "毎朝八時半に出勤します。"],
    ["退勤", "たいきん", "퇴근", "今日は定時に退勤しました。"],
    ["残業", "ざんぎょう", "야근", "今週は残業が多いです。"],
    ["休憩", "きゅうけい", "휴식", "三時に十分休憩します。"],
    ["締め切り", "しめきり", "마감", "レポートの締め切りは金曜日です。"],
    ["提出", "ていしゅつ", "제출", "書類を明日までに提出します。"],
    ["修正", "しゅうせい", "수정", "間違いを修正してください。"],
    ["印刷", "いんさつ", "인쇄", "資料を十部印刷します。"],
    ["保存", "ほぞん", "저장", "作ったファイルを保存します。"],
    ["送信", "そうしん", "송신, 전송", "メールを送信しました。"],
    ["返信", "へんしん", "답장", "今日中にメールへ返信します。"],
    ["授業", "じゅぎょう", "수업", "日本語の授業を受けます。"],
    ["宿題", "しゅくだい", "숙제", "家で宿題をします。"],
    ["試験", "しけん", "시험", "来週、文法の試験があります。"],
    ["教室", "きょうしつ", "교실", "教室に学生が十人います。"],
    ["図書館", "としょかん", "도서관", "図書館で本を借ります。"],
    ["先生", "せんせい", "선생님", "先生に質問しました。"],
    ["学生", "がくせい", "학생", "あの人は大学の学生です。"],
    ["質問", "しつもん", "질문", "分からないところを質問します。"],
    ["答え", "こたえ", "답", "答えをノートに書きます。"],
    ["説明", "せつめい", "설명", "使い方を説明してください。"],
    ["練習", "れんしゅう", "연습", "毎日、漢字を書く練習をします。"],
    ["復習", "ふくしゅう", "복습", "授業の後で文法を復習します。"],
    ["予習", "よしゅう", "예습", "明日の課を予習します。"],
    ["勉強", "べんきょう", "공부", "平日は日本語を勉強します。"],
    ["成績", "せいせき", "성적", "試験の成績が上がりました。"],
    ["欠席", "けっせき", "결석", "体調が悪くて授業を欠席しました。"],
    ["出席", "しゅっせき", "출석", "オンラインの会議に出席します。"],
    ["担当", "たんとう", "담당", "この仕事は私が担当します。"],
  ],
  4: [
    ["趣味", "しゅみ", "취미", "私の趣味は写真です。"],
    ["映画", "えいが", "영화", "週末に映画を見ました。"],
    ["音楽", "おんがく", "음악", "仕事の後で音楽を聞きます。"],
    ["読書", "どくしょ", "독서", "寝る前に読書をします。"],
    ["旅行", "りょこう", "여행", "来年、日本へ旅行したいです。"],
    ["料理", "りょうり", "요리", "韓国料理を作ることができます。"],
    ["写真", "しゃしん", "사진", "友達と写真を撮りました。"],
    ["運動", "うんどう", "운동", "健康のために運動しています。"],
    ["散歩", "さんぽ", "산책", "夕方、公園を散歩します。"],
    ["買い物", "かいもの", "쇼핑", "駅前で買い物をしました。"],
    ["ゲーム", "ゲーム", "게임", "友達とオンラインゲームをします。"],
    ["漫画", "まんが", "만화", "日本語の漫画を読みます。"],
    ["小説", "しょうせつ", "소설", "短い小説を一冊読みました。"],
    ["美術館", "びじゅつかん", "미술관", "日曜日に美術館へ行きました。"],
    ["博物館", "はくぶつかん", "박물관", "この博物館は月曜日が休みです。"],
    ["公園", "こうえん", "공원", "公園で友達に会います。"],
    ["海", "うみ", "바다", "夏に海で泳ぎたいです。"],
    ["山", "やま", "산", "秋に山へ登りました。"],
    ["温泉", "おんせん", "온천", "日本の温泉に入ったことがあります。"],
    ["試合", "しあい", "경기", "昨日の試合は面白かったです。"],
    ["経験", "けいけん", "경험", "海外で働いた経験があります。"],
    ["思い出", "おもいで", "추억", "旅行の思い出を話しました。"],
    ["友達", "ともだち", "친구", "日本人の友達と毎日話します。"],
    ["親友", "しんゆう", "절친", "彼は高校からの親友です。"],
    ["仲間", "なかま", "동료, 동료 집단", "同じ趣味の仲間ができました。"],
    ["家族", "かぞく", "가족", "週末は家族と過ごします。"],
    ["両親", "りょうしん", "부모님", "両親に旅行の写真を見せました。"],
    ["兄弟", "きょうだい", "형제자매", "兄弟は二人います。"],
    ["姉妹", "しまい", "자매", "二人はとても仲のいい姉妹です。"],
    ["先輩", "せんぱい", "선배", "会社の先輩に教えてもらいました。"],
    ["後輩", "こうはい", "후배", "後輩に資料を送ってあげました。"],
    ["誘う", "さそう", "권하다, 초대하다", "友達を食事に誘いました。"],
    ["断る", "ことわる", "거절하다", "忙しかったので誘いを断りました。"],
    ["紹介", "しょうかい", "소개", "友達を家族に紹介します。"],
    ["会う", "あう", "만나다", "来週、日本人の友達に会います。"],
    ["話す", "はなす", "말하다", "趣味について日本語で話します。"],
    ["楽しむ", "たのしむ", "즐기다", "旅行先で食事を楽しみました。"],
    ["興味", "きょうみ", "흥미", "日本の文化に興味があります。"],
    ["得意", "とくい", "잘함, 자신 있음", "漢字を読むのが得意です。"],
    ["苦手", "にがて", "서투름, 어려워함", "カタカナを書くのが苦手です。"],
  ],
};

const vocabulary = n3Vocabulary;
const vocabularyAcceptedMeanings = Object.freeze({
  "スケジュール": ["스케줄"],
  "なるべく": ["되도록", "되도록이면", "될 수 있는 한", "가급적"],
});
export const contentValidation = Object.freeze({
  vocabulary: validateVocabularyCurriculum(vocabulary),
  kanji: validateKanjiCurriculum(n3Kanji),
  grammar: grammarValidation,
});
if (!contentValidation.vocabulary.ok || !contentValidation.kanji.ok || !contentValidation.grammar.ok) {
  throw new Error([
    ...contentValidation.vocabulary.errors,
    ...contentValidation.kanji.errors,
    ...contentValidation.grammar.errors,
  ].join("\n"));
}

function addStudyDays(iso, studyDayOffset) {
  let date = new Date(`${iso}T00:00:00Z`);
  let remaining = studyDayOffset;
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    const day = date.getUTCDay();
    if (day >= 1 && day <= 5) remaining--;
  }
  return date.toISOString().slice(0, 10);
}

const posLabels = Object.freeze({
  noun: "명사",
  verb: "동사",
  "i-adjective": "い형용사",
  "na-adjective": "な형용사",
  adverb: "부사",
  "noun-suru": "명사·する동사",
});

export function vocabularyBack(word, reading, meaning, example, pos = "noun", exampleRuby = "", exampleKorean = "", exampleMeaning = "", acceptedMeanings = [], readingLayout = {}) {
  const aids = vocabularyReadingAids(reading);
  const conjugation = vocabularyConjugation(word, reading, pos);
  const conjugationLines = conjugation ? `\n기본 활용: ${conjugation.forms}\n어미 변화: ${conjugation.rule}` : "";
  const acceptedMeaningLine = acceptedMeanings.length ? `\n허용 뜻: ${acceptedMeanings.join("｜")}` : "";
  const headwordRuby = readingLayout.headwordRuby || word;
  const ruby = readingLayout.exampleRuby || exampleRuby || example;
  const korean = exampleKorean || readingLayout.exampleKorean || (ruby.includes("[") ? grammarExampleKorean(ruby) : "");
  const exampleLines = `\n예문: ${example}\n예문 요미가나: ${ruby}${korean ? `\n예문 한글 발음: ${korean}` : ""}${exampleMeaning ? `\n예문 뜻: ${exampleMeaning}` : ""}`;
  return `품사: ${posLabels[pos] || pos}\n히라가나 읽기: ${aids.hiragana}\n한국어식 발음: ${aids.korean}\n단어 요미가나: ${headwordRuby}\n뜻: ${meaning}${acceptedMeaningLine}${conjugationLines}${exampleLines}`;
}

export function seedCards() {
  const cards = [];
  let vocabularyGlobalIndex = 0;
  for (const dayText of Object.keys(vocabulary).sort((a, b) => Number(a) - Number(b))) {
    const curriculumDay = Number(dayText);
    vocabulary[curriculumDay].forEach(([front, reading, meaning, example, pos, exampleRuby, exampleKorean, exampleMeaning, tier], index) => {
      const curriculumWeek = Math.floor((curriculumDay - 1) / 5) + 1;
      const cardId = `vocab-w${String(curriculumDay).padStart(2, "0")}-${String(index + 1).padStart(3, "0")}`;
      const scriptTag = reading === front ? "kana" : "kanji";
      const examTags = scriptTag === "kanji"
        ? ["exam-kanji-reading", "exam-orthography", "exam-context", "exam-usage"]
        : ["exam-context", "exam-usage"];
      cards.push({
        id: cardId,
        deck: "vocabulary",
        card_type: "recognition",
        front,
        back: vocabularyBack(front, reading, meaning, example, pos, exampleRuby, exampleKorean, exampleMeaning || reviewedVocabularyExampleMeanings[cardId] || "", vocabularyAcceptedMeanings[front] || [], vocabularyReadingLayouts[`${front}\u0000${reading}`] || {}),
        tags: [
          `week${String(curriculumWeek).padStart(2, "0")}`,
          `day${String(curriculumDay).padStart(3, "0")}`,
          scriptTag,
          pos,
          `tier-${tier || "foundation-n3-bridge"}`,
          "content-reviewed",
          ...examTags,
        ],
        state: "new",
        interval: 0,
        ease: 2.5,
        due: addStudyDays(courseStart, curriculumDay - 1),
        reps: 0,
        lapses: 0,
        last_review: null,
        taught_at: null,
        first_test_at: null,
        last_error_type: null,
        created: "2026-07-27",
        suspended: false,
        source: curriculumDay <= 10 ? "curated-n3-bridge-v2" : "reviewed-jmdict-bccwj-jlpt-v3",
      });
      vocabularyGlobalIndex++;
    });
  }
  for (const grammarCard of reviewedGrammarCards) {
    cards.push({
      id: grammarCard.id,
      deck: "grammar",
      card_type: "grammar-concept",
      front: grammarCard.front,
      back: grammarBack(grammarCard),
      tags: [
        `week${String(grammarCard.week).padStart(2, "0")}`,
        `day${String(grammarCard.day).padStart(3, "0")}`,
        "content-reviewed",
        "grammar-structured-v4",
        "exam-form-selection",
        "exam-sentence-composition",
        "exam-text-grammar",
        ...grammarCard.tags,
      ],
      state: "new",
      interval: 0,
      ease: 2.5,
      due: grammarCard.due,
      reps: 0,
      lapses: 0,
      last_review: null,
      taught_at: null,
      first_test_at: null,
      last_error_type: null,
      created: "2026-07-27",
      suspended: false,
      source: "curated-n3-grammar-v4",
    });
  }
  for (const [dayText, rows] of Object.entries(n3Kanji)) {
    const curriculumDay = Number(dayText);
    const curriculumWeek = Math.floor((curriculumDay - 1) / 5) + 1;
    rows.forEach(([character, meaning, onReading, kunReading, word, wordReading, wordMeaning], index) => {
      const aids = vocabularyReadingAids(wordReading);
      const readingLayout = vocabularyReadingLayouts[`${word}\u0000${wordReading}`] || {};
      cards.push({
        id: `kanji-d${String(curriculumDay).padStart(3, "0")}-${String(index + 1).padStart(2, "0")}`,
        deck: "kanji",
        card_type: "kanji",
        front: character,
        back: `뜻: ${meaning}\n음독: ${onReading}\n훈독: ${kunReading}\n핵심 단어: ${word}（${wordReading}）\n단어 요미가나: ${readingLayout.headwordRuby || word}\n한국어식 발음: ${aids.korean}\n단어 뜻: ${wordMeaning}`,
        tags: [
          `week${String(curriculumWeek).padStart(2, "0")}`,
          `day${String(curriculumDay).padStart(3, "0")}`,
          "kanji",
          "tier-foundation-n3-bridge",
          "content-reviewed",
          "exam-kanji-reading",
          "exam-orthography",
        ],
        state: "new",
        interval: 0,
        ease: 2.5,
        due: addStudyDays(courseStart, curriculumDay - 1),
        reps: 0,
        lapses: 0,
        last_review: null,
        taught_at: null,
        first_test_at: null,
        last_error_type: null,
        created: "2026-07-27",
        suspended: false,
        source: "curated-n3-kanji-v1",
      });
    });
  }
  return cards;
}

export const contentSummary = Object.freeze({
  reviewed_days: Object.keys(vocabulary).length,
  weeks: Math.ceil(Object.keys(vocabulary).length / 5),
  vocabulary: Object.values(vocabulary).reduce((sum, items) => sum + items.length, 0),
  kanji: Object.values(n3Kanji).reduce((sum, items) => sum + items.length, 0),
  grammar: reviewedGrammarCards.length,
  target_vocabulary: masteryTargets.vocabulary,
  target_kanji: masteryTargets.kanji,
  target_grammar: grammarMasteryTarget,
  validation: contentValidation,
});
