const expression = (value) => Object.freeze(value);
const question = (value) => Object.freeze(value);
const exam = (value) => Object.freeze({
  ...value,
  questions: Object.freeze(value.questions.map(question)),
});

export const practicalCategoryLabels = Object.freeze({
  compound: "복합동사",
  collocation: "자주 쓰는 결합",
  idiom: "관용구",
  fixed: "상황 고정표현",
});

export const practicalDifficultyLabels = Object.freeze({
  low: {
    label: "하",
    title: "단문 문맥",
    description: "한 문장을 읽고 뜻이나 들어갈 표현을 고릅니다.",
    contextGuide: "1문장 · 인식 중심",
  },
  medium: {
    label: "중",
    title: "연속 문맥",
    description: "2~5문장의 흐름을 읽고 표현을 고르거나 직접 씁니다.",
    contextGuide: "2~5문장 · 관계 파악",
  },
  high: {
    label: "상",
    title: "문단 독해",
    description: "한 문단을 읽고 표현의 의미·용법·문맥 적합성을 판단합니다.",
    contextGuide: "한 문단 · 추론과 산출",
  },
});

export const practicalExpressions = Object.freeze([
  expression({
    id: "pe-001", expression: "気をつける", reading: "きをつける", ruby: "気[き]をつける",
    meaning: "주의하다, 조심하다", category: "collocation", difficulty: "low", register: "일상·업무",
    pattern: "사람·사물＋に気をつける／행동＋ように気をつける",
    note: "단순히 ‘보다’가 아니라 위험이나 실수가 없도록 의식해서 조심한다는 뜻입니다.",
    example: "帰り道は車に気をつけてください。", exampleRuby: "帰[かえ]り道[みち]は車[くるま]に気[き]をつけてください。",
    exampleMeaning: "돌아가는 길에는 차를 조심하세요.",
  }),
  expression({
    id: "pe-002", expression: "間に合う", reading: "まにあう", ruby: "間[ま]に合[あ]う",
    meaning: "시간에 맞다, 늦지 않다", category: "collocation", difficulty: "low", register: "일상·업무",
    pattern: "시간·마감＋に間に合う",
    note: "사람이 아니라 열차·회의·마감 같은 기준 시점에 늦지 않는 상황에 씁니다.",
    example: "今出れば九時の電車に間に合います。", exampleRuby: "今[いま]出[で]れば九時[くじ]の電車[でんしゃ]に間[ま]に合[あ]います。",
    exampleMeaning: "지금 나가면 9시 전철에 늦지 않습니다.",
  }),
  expression({
    id: "pe-003", expression: "立ち寄る", reading: "たちよる", ruby: "立[た]ち寄[よ]る",
    meaning: "가는 길에 잠깐 들르다", category: "compound", difficulty: "low", register: "일상",
    pattern: "장소＋に立ち寄る",
    note: "목적지로 가는 도중 다른 장소에 잠시 들르는 느낌이 있습니다.",
    example: "仕事の帰りにスーパーへ立ち寄りました。", exampleRuby: "仕事[しごと]の帰[かえ]りにスーパーへ立[た]ち寄[よ]りました。",
    exampleMeaning: "퇴근길에 슈퍼에 잠깐 들렀습니다.",
  }),
  expression({
    id: "pe-004", expression: "売り切れる", reading: "うりきれる", ruby: "売[う]り切[き]れる",
    meaning: "다 팔리다, 매진되다", category: "compound", difficulty: "low", register: "일상·상점",
    pattern: "상품＋が売り切れる",
    note: "자동사이므로 매진된 상품에는 조사 が를 씁니다. 가게가 상품을 다 파는 것은 売り切る입니다.",
    example: "人気の弁当は昼前に売り切れました。", exampleRuby: "人気[にんき]の弁当[べんとう]は昼前[ひるまえ]に売[う]り切[き]れました。",
    exampleMeaning: "인기 도시락은 점심 전에 매진되었습니다.",
  }),
  expression({
    id: "pe-005", expression: "お疲れさまです", reading: "おつかれさまです", ruby: "お疲[つか]れさまです",
    meaning: "수고하십니다／수고하셨습니다", category: "fixed", difficulty: "low", register: "직장",
    pattern: "직장 동료에게 인사·대화 시작·업무 종료 시 사용",
    note: "상황에 따라 현재의 인사와 수고에 대한 말 모두가 됩니다. 고객에게 쓰는 기본 인사는 아닙니다.",
    example: "お疲れさまです。資料を送ります。", exampleRuby: "お疲[つか]れさまです。資料[しりょう]を送[おく]ります。",
    exampleMeaning: "수고하십니다. 자료를 보내겠습니다.",
  }),
  expression({
    id: "pe-006", expression: "お先に失礼します", reading: "おさきにしつれいします", ruby: "お先[さき]に失礼[しつれい]します",
    meaning: "먼저 들어가 보겠습니다", category: "fixed", difficulty: "low", register: "직장",
    pattern: "다른 사람보다 먼저 퇴근하거나 자리를 뜰 때 사용",
    note: "문자 그대로의 사과보다 ‘제가 먼저 가겠습니다’라는 직장 인사에 가깝습니다.",
    example: "仕事が終わったので、お先に失礼します。", exampleRuby: "仕事[しごと]が終[お]わったので、お先[さき]に失礼[しつれい]します。",
    exampleMeaning: "일이 끝났으므로 먼저 들어가 보겠습니다.",
  }),
  expression({
    id: "pe-007", expression: "連絡を取る", reading: "れんらくをとる", ruby: "連絡[れんらく]を取[と]る",
    meaning: "연락을 취하다, 서로 연락하다", category: "collocation", difficulty: "low", register: "일상·업무",
    pattern: "사람＋と連絡を取る",
    note: "단순히 한 번 알리는 連絡する보다 상대와 연락이 닿고 오가는 느낌이 강합니다.",
    example: "担当者と連絡を取って日程を決めます。", exampleRuby: "担当者[たんとうしゃ]と連絡[れんらく]を取[と]って日程[にってい]を決[き]めます。",
    exampleMeaning: "담당자와 연락을 취해 일정을 정합니다.",
  }),
  expression({
    id: "pe-008", expression: "予定を立てる", reading: "よていをたてる", ruby: "予定[よてい]を立[た]てる",
    meaning: "계획을 세우다", category: "collocation", difficulty: "low", register: "일상·업무",
    pattern: "여행·업무 등의 予定を立てる",
    note: "구체적인 일정을 계획하는 결합입니다. 予定がある는 ‘예정이 있다’입니다.",
    example: "週末に旅行の予定を立てました。", exampleRuby: "週末[しゅうまつ]に旅行[りょこう]の予定[よてい]を立[た]てました。",
    exampleMeaning: "주말에 여행 계획을 세웠습니다.",
  }),
  expression({
    id: "pe-009", expression: "持ち帰る", reading: "もちかえる", ruby: "持[も]ち帰[かえ]る",
    meaning: "가지고 돌아가다, 포장해 가다", category: "compound", difficulty: "low", register: "일상·업무",
    pattern: "물건＋を持ち帰る",
    note: "음식 포장은 持ち帰り라는 명사로도 자주 씁니다.",
    example: "この資料は家に持ち帰ってもいいですか。", exampleRuby: "この資料[しりょう]は家[いえ]に持[も]ち帰[かえ]ってもいいですか。",
    exampleMeaning: "이 자료는 집에 가지고 가도 됩니까?",
  }),
  expression({
    id: "pe-010", expression: "お待たせしました", reading: "おまたせしました", ruby: "お待[ま]たせしました",
    meaning: "기다리게 해서 죄송합니다／기다리셨습니다", category: "fixed", difficulty: "low", register: "서비스·일상",
    pattern: "상대를 기다리게 한 뒤 응대를 시작할 때 사용",
    note: "직역보다 서비스 상황의 정형 인사로 익히는 편이 자연스럽습니다.",
    example: "お待たせしました。ご注文の料理です。", exampleRuby: "お待[ま]たせしました。ご注文[ちゅうもん]の料理[りょうり]です。",
    exampleMeaning: "기다리셨습니다. 주문하신 음식입니다.",
  }),
  expression({
    id: "pe-011", expression: "役に立つ", reading: "やくにたつ", ruby: "役[やく]に立[た]つ",
    meaning: "도움이 되다, 쓸모가 있다", category: "collocation", difficulty: "low", register: "일상·업무",
    pattern: "사물·정보＋が／に役に立つ",
    note: "役に立てる는 ‘도움을 주다’라는 타동사적 표현으로 구별합니다.",
    example: "この表は単語の復習に役に立ちます。", exampleRuby: "この表[ひょう]は単語[たんご]の復習[ふくしゅう]に役[やく]に立[た]ちます。",
    exampleMeaning: "이 표는 단어 복습에 도움이 됩니다.",
  }),
  expression({
    id: "pe-012", expression: "迷惑をかける", reading: "めいわくをかける", ruby: "迷惑[めいわく]をかける",
    meaning: "폐를 끼치다", category: "collocation", difficulty: "low", register: "일상·업무",
    pattern: "사람＋に迷惑をかける",
    note: "피해나 불편을 준 상대에는 に를 씁니다. 사과 표현과 함께 자주 나옵니다.",
    example: "遅れて皆さんに迷惑をかけました。", exampleRuby: "遅[おく]れて皆[みな]さんに迷惑[めいわく]をかけました。",
    exampleMeaning: "늦어서 여러분께 폐를 끼쳤습니다.",
  }),

  expression({
    id: "pe-013", expression: "取り組む", reading: "とりくむ", ruby: "取[と]り組[く]む",
    meaning: "과제나 일에 본격적으로 임하다", category: "compound", difficulty: "medium", register: "업무·학습",
    pattern: "과제·문제＋に取り組む",
    note: "단순히 일을 ‘하다’보다 목적을 갖고 진지하게 힘쓰는 뉘앙스입니다.",
    example: "会社全体で新しい課題に取り組んでいます。", exampleRuby: "会社[かいしゃ]全体[ぜんたい]で新[あたら]しい課題[かだい]に取[と]り組[く]んでいます。",
    exampleMeaning: "회사 전체가 새로운 과제에 힘써 임하고 있습니다.",
  }),
  expression({
    id: "pe-014", expression: "見直す", reading: "みなおす", ruby: "見[み]直[なお]す",
    meaning: "다시 검토하다, 재평가하다", category: "compound", difficulty: "medium", register: "일상·업무",
    pattern: "계획·내용·방법＋を見直す",
    note: "문서를 다시 보는 행위뿐 아니라 계획이나 평가를 고쳐 검토한다는 뜻도 있습니다.",
    example: "予算が足りないので計画を見直します。", exampleRuby: "予算[よさん]が足[た]りないので計画[けいかく]を見[み]直[なお]します。",
    exampleMeaning: "예산이 부족해서 계획을 재검토합니다.",
  }),
  expression({
    id: "pe-015", expression: "申し込む", reading: "もうしこむ", ruby: "申[もう]し込[こ]む",
    meaning: "신청하다", category: "compound", difficulty: "medium", register: "일상·업무",
    pattern: "행사·서비스＋に申し込む",
    note: "신청 대상에는 に를 쓰며, 申込는 신청서·신청이라는 명사로도 사용합니다.",
    example: "来月の日本語講座に申し込みました。", exampleRuby: "来月[らいげつ]の日本語[にほんご]講座[こうざ]に申[もう]し込[こ]みました。",
    exampleMeaning: "다음 달 일본어 강좌에 신청했습니다.",
  }),
  expression({
    id: "pe-016", expression: "引き受ける", reading: "ひきうける", ruby: "引[ひ]き受[う]ける",
    meaning: "일이나 부탁을 맡다, 받아들이다", category: "compound", difficulty: "medium", register: "일상·업무",
    pattern: "일·역할·부탁＋を引き受ける",
    note: "부담이나 책임이 따르는 일을 수락해 맡는다는 뉘앙스가 있습니다.",
    example: "急でしたが、その仕事を引き受けました。", exampleRuby: "急[きゅう]でしたが、その仕事[しごと]を引[ひ]き受[う]けました。",
    exampleMeaning: "갑작스러웠지만 그 일을 맡았습니다.",
  }),
  expression({
    id: "pe-017", expression: "話し合う", reading: "はなしあう", ruby: "話[はな]し合[あ]う",
    meaning: "서로 의논하다", category: "compound", difficulty: "medium", register: "일상·업무",
    pattern: "사람＋と／주제＋について話し合う",
    note: "一方的に話す가 아니라 서로 의견을 주고받는 상호 동작입니다.",
    example: "問題の解決方法について皆で話し合いました。", exampleRuby: "問題[もんだい]の解決[かいけつ]方法[ほうほう]について皆[みな]で話[はな]し合[あ]いました。",
    exampleMeaning: "문제의 해결 방법에 대해 모두 함께 의논했습니다.",
  }),
  expression({
    id: "pe-018", expression: "思い出す", reading: "おもいだす", ruby: "思[おも]い出[だ]す",
    meaning: "생각해 내다, 떠올리다", category: "compound", difficulty: "medium", register: "일상",
    pattern: "기억·사람·일＋を思い出す",
    note: "기억하고 있는 상태인 覚えている와 달리 잊고 있던 기억이 다시 떠오르는 동작입니다.",
    example: "この写真を見ると学生時代を思い出します。", exampleRuby: "この写真[しゃしん]を見[み]ると学生[がくせい]時代[じだい]を思[おも]い出[だ]します。",
    exampleMeaning: "이 사진을 보면 학창 시절이 떠오릅니다.",
  }),
  expression({
    id: "pe-019", expression: "都合がつく", reading: "つごうがつく", ruby: "都合[つごう]がつく",
    meaning: "시간이나 사정이 맞다", category: "collocation", difficulty: "medium", register: "일상·업무",
    pattern: "시간＋は都合がつく／都合がつかない",
    note: "좋고 나쁨보다 일정이나 사정상 가능한지를 말합니다.",
    example: "金曜日の午後なら都合がつきます。", exampleRuby: "金曜日[きんようび]の午後[ごご]なら都合[つごう]がつきます。",
    exampleMeaning: "금요일 오후라면 시간이 됩니다.",
  }),
  expression({
    id: "pe-020", expression: "手間がかかる", reading: "てまがかかる", ruby: "手間[てま]がかかる",
    meaning: "손이 많이 가다, 시간과 노력이 들다", category: "collocation", difficulty: "medium", register: "일상·업무",
    pattern: "작업＋に手間がかかる",
    note: "돈이 드는 お金がかかる와 달리 수고와 과정이 많이 필요함을 나타냅니다.",
    example: "この作業は細かくて手間がかかります。", exampleRuby: "この作業[さぎょう]は細[こま]かくて手間[てま]がかかります。",
    exampleMeaning: "이 작업은 세밀해서 손이 많이 갑니다.",
  }),
  expression({
    id: "pe-021", expression: "目を通す", reading: "めをとおす", ruby: "目[め]を通[とお]す",
    meaning: "처음부터 끝까지 대강 읽어보다", category: "idiom", difficulty: "medium", register: "업무·학습",
    pattern: "문서·자료＋に目を通す",
    note: "세부를 정밀하게 검토한다기보다 전체 내용을 한 번 훑어보는 표현입니다.",
    example: "会議の前にこの資料に目を通してください。", exampleRuby: "会議[かいぎ]の前[まえ]にこの資料[しりょう]に目[め]を通[とお]してください。",
    exampleMeaning: "회의 전에 이 자료를 훑어봐 주세요.",
  }),
  expression({
    id: "pe-022", expression: "手が空く", reading: "てがあく", ruby: "手[て]が空[あ]く",
    meaning: "하던 일이 끝나 여유가 생기다", category: "idiom", difficulty: "medium", register: "일상·업무",
    pattern: "手が空いたら＋부탁",
    note: "손이 물리적으로 비어 있다는 뜻보다 지금 맡은 일이 없어 도움을 줄 수 있는 상태를 말합니다.",
    example: "手が空いたら、少し手伝ってください。", exampleRuby: "手[て]が空[あ]いたら、少[すこ]し手伝[てつだ]ってください。",
    exampleMeaning: "손이 비면 조금 도와주세요.",
  }),
  expression({
    id: "pe-023", expression: "承知しました", reading: "しょうちしました", ruby: "承知[しょうち]しました",
    meaning: "알겠습니다, 요청을 이해하고 받아들였습니다", category: "fixed", difficulty: "medium", register: "업무",
    pattern: "상대의 지시·요청에 대한 정중한 응답",
    note: "目上나 거래처의 요청을 정중하게 수락할 때 적합합니다. 친한 친구 사이에서는 딱딱합니다.",
    example: "承知しました。今日中に確認します。", exampleRuby: "承知[しょうち]しました。今日中[きょうじゅう]に確認[かくにん]します。",
    exampleMeaning: "알겠습니다. 오늘 중으로 확인하겠습니다.",
  }),
  expression({
    id: "pe-024", expression: "～ていただけますか", reading: "ていただけますか", ruby: "～ていただけますか",
    meaning: "～해 주실 수 있습니까?", category: "fixed", difficulty: "medium", register: "정중한 부탁",
    pattern: "동사 て형＋いただけますか",
    note: "상대에게 행동을 정중하게 부탁합니다. 자신의 행동에 붙이지 않습니다.",
    example: "こちらにお名前を書いていただけますか。", exampleRuby: "こちらにお名前[なまえ]を書[か]いていただけますか。",
    exampleMeaning: "여기에 성함을 적어 주실 수 있습니까?",
  }),

  expression({
    id: "pe-025", expression: "書き直す", reading: "かきなおす", ruby: "書[か]き直[なお]す",
    meaning: "다시 쓰다, 고쳐 쓰다", category: "compound", difficulty: "high", register: "일상·업무",
    pattern: "문서·문장＋を最初から／一部書き直す",
    note: "直す가 다른 동사의 ます형 어간 뒤에 붙어 그 행동을 다시 제대로 한다는 뜻을 만듭니다.",
    example: "説明が分かりにくかったので書き直しました。", exampleRuby: "説明[せつめい]が分[わ]かりにくかったので書[か]き直[なお]しました。",
    exampleMeaning: "설명이 이해하기 어려워서 고쳐 썼습니다.",
  }),
  expression({
    id: "pe-026", expression: "使い切る", reading: "つかいきる", ruby: "使[つか]い切[き]る",
    meaning: "남김없이 다 쓰다", category: "compound", difficulty: "high", register: "일상·업무",
    pattern: "물건·예산＋を使い切る",
    note: "切る가 동사 뒤에서 동작을 끝까지 완전히 함을 나타냅니다.",
    example: "今月の予算を全部使い切ってしまいました。", exampleRuby: "今月[こんげつ]の予算[よさん]を全部[ぜんぶ]使[つか]い切[き]ってしまいました。",
    exampleMeaning: "이번 달 예산을 전부 써 버렸습니다.",
  }),
  expression({
    id: "pe-027", expression: "責任を持つ", reading: "せきにんをもつ", ruby: "責任[せきにん]を持[も]つ",
    meaning: "책임을 지다, 책임감을 갖다", category: "collocation", difficulty: "high", register: "업무",
    pattern: "일·결과＋に責任を持つ",
    note: "責任を取る가 문제의 결과에 책임지고 조치한다는 뜻이라면, 持つ는 맡은 일에 책임감을 갖는 의미가 중심입니다.",
    example: "自分の仕事には最後まで責任を持ってください。", exampleRuby: "自分[じぶん]の仕事[しごと]には最後[さいご]まで責任[せきにん]を持[も]ってください。",
    exampleMeaning: "자신의 일에는 끝까지 책임을 져 주세요.",
  }),
  expression({
    id: "pe-028", expression: "間を置く", reading: "まをおく", ruby: "間[ま]を置[お]く",
    meaning: "시간이나 간격을 두다", category: "collocation", difficulty: "high", register: "일상·업무",
    pattern: "기간＋間を置く／少し間を置いて",
    note: "공간상의 간격과 시간상의 간격에 모두 쓸 수 있으며, 생각을 정리하기 위해 잠시 미루는 문맥에도 나옵니다.",
    example: "少し間を置いてから、もう一度話しましょう。", exampleRuby: "少[すこ]し間[ま]を置[お]いてから、もう一度[いちど]話[はな]しましょう。",
    exampleMeaning: "조금 시간을 둔 뒤 다시 이야기합시다.",
  }),
  expression({
    id: "pe-029", expression: "頭に入れる", reading: "あたまにいれる", ruby: "頭[あたま]に入[い]れる",
    meaning: "기억해 두다, 숙지하다", category: "idiom", difficulty: "high", register: "일상·업무",
    pattern: "규칙·정보＋を頭に入れる",
    note: "단순히 외우기보다 이후 행동에 쓸 수 있도록 내용을 이해하고 기억해 둔다는 뜻입니다.",
    example: "作業の手順を頭に入れてから始めます。", exampleRuby: "作業[さぎょう]の手順[てじゅん]を頭[あたま]に入[い]れてから始[はじ]めます。",
    exampleMeaning: "작업 순서를 숙지한 다음 시작합니다.",
  }),
  expression({
    id: "pe-030", expression: "足を運ぶ", reading: "あしをはこぶ", ruby: "足[あし]を運[はこ]ぶ",
    meaning: "일부러 직접 찾아가다", category: "idiom", difficulty: "high", register: "일상·격식",
    pattern: "장소＋に／まで足を運ぶ",
    note: "단순 이동보다 시간과 노력을 들여 현장에 직접 간다는 뉘앙스가 있습니다.",
    example: "詳しい話を聞くために現地まで足を運びました。", exampleRuby: "詳[くわ]しい話[はなし]を聞[き]くために現地[げんち]まで足[あし]を運[はこ]びました。",
    exampleMeaning: "자세한 이야기를 듣기 위해 현지까지 직접 찾아갔습니다.",
  }),
  expression({
    id: "pe-031", expression: "顔が広い", reading: "かおがひろい", ruby: "顔[かお]が広[ひろ]い",
    meaning: "아는 사람이 많고 인맥이 넓다", category: "idiom", difficulty: "high", register: "일상",
    pattern: "사람＋は顔が広い",
    note: "얼굴 모양이 아니라 여러 분야에 아는 사람이 많다는 관용 표현입니다.",
    example: "田中さんは業界で顔が広い人です。", exampleRuby: "田中[たなか]さんは業界[ぎょうかい]で顔[かお]が広[ひろ]い人[ひと]です。",
    exampleMeaning: "다나카 씨는 업계에서 인맥이 넓은 사람입니다.",
  }),
  expression({
    id: "pe-032", expression: "気が合う", reading: "きがあう", ruby: "気[き]が合[あ]う",
    meaning: "성격이나 취향이 잘 맞다", category: "idiom", difficulty: "high", register: "일상",
    pattern: "사람＋と気が合う",
    note: "의견 하나가 같은 意見が合う보다 사람끼리 전반적인 성격과 감각이 잘 맞는다는 뜻입니다.",
    example: "趣味が同じなので、彼とは気が合います。", exampleRuby: "趣味[しゅみ]が同[おな]じなので、彼[かれ]とは気[き]が合[あ]います。",
    exampleMeaning: "취미가 같아서 그와는 성격이 잘 맞습니다.",
  }),
  expression({
    id: "pe-033", expression: "口に合う", reading: "くちにあう", ruby: "口[くち]に合[あ]う",
    meaning: "음식이 입맛에 맞다", category: "idiom", difficulty: "high", register: "일상·접객",
    pattern: "음식＋が人の口に合う",
    note: "맛이 객관적으로 좋다는 뜻보다 먹는 사람의 취향에 맞는지를 말합니다.",
    example: "この料理はお口に合いましたか。", exampleRuby: "この料理[りょうり]はお口[くち]に合[あ]いましたか。",
    exampleMeaning: "이 음식은 입맛에 맞으셨습니까?",
  }),
  expression({
    id: "pe-034", expression: "話がまとまる", reading: "はなしがまとまる", ruby: "話[はなし]がまとまる",
    meaning: "협의가 정리되어 결론이 나다", category: "idiom", difficulty: "high", register: "업무·일상",
    pattern: "話／交渉＋がまとまる",
    note: "내용이 보기 좋게 정리된다는 뜻도 있지만, 대화나 교섭에서는 합의가 성립한다는 의미가 자주 나옵니다.",
    example: "条件を確認して、ようやく話がまとまりました。", exampleRuby: "条件[じょうけん]を確認[かくにん]して、ようやく話[はなし]がまとまりました。",
    exampleMeaning: "조건을 확인하고 마침내 협의가 정리되었습니다.",
  }),
  expression({
    id: "pe-035", expression: "お世話になっております", reading: "おせわになっております", ruby: "お世話[せわ]になっております",
    meaning: "항상 신세 지고 있습니다", category: "fixed", difficulty: "high", register: "거래처·업무",
    pattern: "업무 전화·메일의 첫인사",
    note: "실제 도움 하나만을 가리키기보다 현재 거래·관계가 이어지는 상대에게 쓰는 정형 인사입니다.",
    example: "いつもお世話になっております。山田商事の金です。", exampleRuby: "いつもお世話[せわ]になっております。山田[やまだ]商事[しょうじ]の金[キム]です。",
    exampleMeaning: "항상 신세 지고 있습니다. 야마다상사의 김입니다.",
  }),
  expression({
    id: "pe-036", expression: "～てもよろしいでしょうか", reading: "てもよろしいでしょうか", ruby: "～てもよろしいでしょうか",
    meaning: "～해도 괜찮겠습니까?", category: "fixed", difficulty: "high", register: "격식·업무",
    pattern: "동사 て형＋もよろしいでしょうか",
    note: "자신이 어떤 행동을 해도 되는지 매우 정중하게 허락을 구합니다. 상대에게 행동을 부탁하는 ～ていただけますか와 구별합니다.",
    example: "内容を確認してからご連絡してもよろしいでしょうか。", exampleRuby: "内容[ないよう]を確認[かくにん]してからご連絡[れんらく]してもよろしいでしょうか。",
    exampleMeaning: "내용을 확인한 뒤 연락드려도 괜찮겠습니까?",
  }),
]);

export const practicalExams = Object.freeze([
  exam({
    id: "practical-low-01", difficulty: "low", set: 1, title: "단문 문맥 A",
    guide: "짧은 상황에서 가장 자연스러운 표현을 고릅니다.",
    questions: [
      {
        id: "q1", kind: "choice", expressionId: "pe-001",
        context: "夜は車が多いので、帰り道は十分に（　）ください。",
        prompt: "빈칸에 가장 자연스러운 표현을 고르세요.",
        options: ["気をつけて", "予定を立てて", "連絡を取って", "売り切れて"], correct: 0,
        explanation: "차가 많아 조심하라는 문맥이므로 気をつけて가 알맞습니다.",
      },
      {
        id: "q2", kind: "choice", expressionId: "pe-002",
        context: "今すぐ出れば、九時の会議に（　）。",
        prompt: "문맥에 맞는 표현을 고르세요.",
        options: ["立ち寄ります", "間に合います", "持ち帰ります", "役に立ちます"], correct: 1,
        explanation: "회의 시작 시각에 늦지 않는다는 뜻이므로 間に合います입니다.",
      },
      {
        id: "q3", kind: "choice", expressionId: "pe-003",
        context: "仕事の帰りに薬局へ少し（　）。",
        prompt: "‘가는 길에 잠깐 들르다’에 맞는 표현을 고르세요.",
        options: ["立ち寄ります", "売り切れます", "迷惑をかけます", "連絡を取ります"], correct: 0,
        explanation: "목적지로 가는 도중 잠시 들르는 동작은 立ち寄る입니다.",
      },
      {
        id: "q4", kind: "choice", expressionId: "pe-004",
        context: "人気の商品なので、午後にはもう（　）。",
        prompt: "상품의 상태에 맞는 표현을 고르세요.",
        options: ["持ち帰りました", "売り切れました", "間に合いました", "気をつけました"], correct: 1,
        explanation: "인기 상품이 오후에 다 팔린 상황이므로 売り切れました가 맞습니다.",
      },
      {
        id: "q5", kind: "choice", expressionId: "pe-005",
        context: "会社の同僚に業務メッセージを送ります。",
        prompt: "가장 자연스러운 첫인사를 고르세요.",
        options: ["お疲れさまです", "お待たせしました", "お先に失礼します", "いただきます"], correct: 0,
        explanation: "직장 동료에게 업무 대화를 시작할 때 お疲れさまです를 자연스럽게 씁니다.",
      },
      {
        id: "q6", kind: "choice", expressionId: "pe-006",
        context: "同僚はまだ働いていますが、私は先に退勤します。",
        prompt: "자리를 떠나며 할 인사를 고르세요.",
        options: ["お待たせしました", "お先に失礼します", "承知しました", "お世話になっております"], correct: 1,
        explanation: "다른 사람보다 먼저 퇴근할 때 お先に失礼します라고 합니다.",
      },
    ],
  }),
  exam({
    id: "practical-low-02", difficulty: "low", set: 2, title: "단문 문맥 B",
    guide: "짧은 예문 속 결합과 상황 인사를 구별합니다.",
    questions: [
      {
        id: "q1", kind: "choice", expressionId: "pe-007",
        context: "日程を決めるため、担当者と（　）。",
        prompt: "서로 연락을 주고받는다는 뜻의 표현을 고르세요.",
        options: ["連絡を取ります", "予定を立てます", "役に立ちます", "迷惑をかけます"], correct: 0,
        explanation: "담당자와 연락이 닿고 오가는 상황이므로 連絡を取る가 알맞습니다.",
      },
      {
        id: "q2", kind: "choice", expressionId: "pe-008",
        context: "旅行の前に、みんなで詳しい（　）。",
        prompt: "‘계획을 세우다’에 맞는 표현을 고르세요.",
        options: ["迷惑をかけます", "予定を立てます", "売り切れます", "お待たせします"], correct: 1,
        explanation: "여행 전에 구체적인 계획을 세우는 결합은 予定を立てる입니다.",
      },
      {
        id: "q3", kind: "choice", expressionId: "pe-009",
        context: "残った料理は家に（　）ことができます。",
        prompt: "남은 음식을 포장해 간다는 뜻의 표현을 고르세요.",
        options: ["立ち寄る", "持ち帰る", "間に合う", "気をつける"], correct: 1,
        explanation: "물건이나 음식을 가지고 돌아가는 것은 持ち帰る입니다.",
      },
      {
        id: "q4", kind: "choice", expressionId: "pe-010",
        context: "料理を待っていたお客さんに、店員が料理を運んできました。",
        prompt: "점원이 먼저 할 말로 가장 자연스러운 것을 고르세요.",
        options: ["お先に失礼します", "お疲れさまです", "お待たせしました", "承知しました"], correct: 2,
        explanation: "기다리던 손님에게 응대를 재개할 때 お待たせしました라고 합니다.",
      },
      {
        id: "q5", kind: "choice", expressionId: "pe-011",
        context: "この辞書は日本語の勉強に（　）。",
        prompt: "‘도움이 된다’는 뜻의 표현을 고르세요.",
        options: ["役に立ちます", "迷惑をかけます", "連絡を取ります", "予定を立てます"], correct: 0,
        explanation: "사물이나 정보가 목적에 도움이 되는 것은 役に立つ입니다.",
      },
      {
        id: "q6", kind: "choice", expressionId: "pe-012",
        context: "約束の時間に遅れて、友達に（　）。",
        prompt: "친구에게 불편을 주었다는 뜻의 표현을 고르세요.",
        options: ["間に合いました", "役に立ちました", "迷惑をかけました", "持ち帰りました"], correct: 2,
        explanation: "늦어서 상대에게 폐를 끼친 상황이므로 迷惑をかけました가 맞습니다.",
      },
    ],
  }),
  exam({
    id: "practical-medium-01", difficulty: "medium", set: 1, title: "연속 문맥 A",
    guide: "앞뒤 문장을 연결해 알맞은 표현이나 활용형을 고릅니다.",
    questions: [
      {
        id: "q1", kind: "choice", expressionId: "pe-013",
        context: "新しい製品に問題が見つかりました。会社では専門のチームを作りました。来週から全員でこの問題に（　）予定です。",
        prompt: "문맥상 ‘문제 해결에 본격적으로 임하다’에 맞는 표현을 고르세요.",
        options: ["取り組む", "思い出す", "申し込む", "見直す"], correct: 0,
        explanation: "팀을 만들어 과제 해결에 본격적으로 힘쓰는 문맥이므로 取り組む입니다.",
      },
      {
        id: "q2", kind: "input", expressionId: "pe-014",
        context: "計画に必要な予算が足りません。このままでは実行できないので、内容を（　）ことにしました。",
        prompt: "‘재검토하다’에 해당하는 기본형을 일본어로 쓰세요.",
        accepted: ["見直す"], answer: "見直す",
        explanation: "부족한 예산에 맞게 계획 내용을 다시 검토하므로 見直す가 알맞습니다.",
      },
      {
        id: "q3", kind: "choice", expressionId: "pe-015",
        context: "市の日本語講座は来月始まります。参加したい人は、今週中にインターネットで（　）ください。",
        prompt: "강좌 참가 절차에 맞는 표현을 고르세요.",
        options: ["引き受けて", "話し合って", "申し込んで", "思い出して"], correct: 2,
        explanation: "강좌 참가를 신청하는 절차이므로 申し込んで가 맞습니다.",
      },
      {
        id: "q4", kind: "input", expressionId: "pe-016",
        context: "同僚が急に休むことになりました。少し大変ですが、代わりにその仕事を（　）。",
        prompt: "‘그 일을 맡았습니다’가 되도록 일본어 활용형을 쓰세요.",
        accepted: ["引き受けました"], answer: "引き受けました",
        explanation: "책임이 따르는 동료의 일을 대신 맡았으므로 引き受けました가 자연스럽습니다.",
      },
      {
        id: "q5", kind: "choice", expressionId: "pe-017",
        context: "二人の意見は違っていました。すぐに決めるのではなく、理由を説明しながらよく（　）ことにしました。",
        prompt: "서로 의견을 주고받는 동작을 고르세요.",
        options: ["見直す", "話し合う", "申し込む", "取り組む"], correct: 1,
        explanation: "서로 다른 의견의 이유를 주고받는 것은 話し合う입니다.",
      },
      {
        id: "q6", kind: "input", expressionId: "pe-018",
        context: "古い写真を見つけました。見ているうちに、学生のころの出来事を（　）。",
        prompt: "‘떠올렸습니다’가 되도록 일본어로 쓰세요.",
        accepted: ["思い出しました"], answer: "思い出しました",
        explanation: "사진을 계기로 과거의 기억이 다시 떠올랐으므로 思い出しました입니다.",
      },
    ],
  }),
  exam({
    id: "practical-medium-02", difficulty: "medium", set: 2, title: "연속 문맥 B",
    guide: "2~5문장의 상황을 읽고 관용적 결합과 정중 표현을 구별합니다.",
    questions: [
      {
        id: "q1", kind: "choice", expressionId: "pe-019",
        context: "来週、打ち合わせをしたいです。月曜日は出張ですが、火曜日の午後なら時間があります。火曜日なら（　）。",
        prompt: "일정상 가능하다는 뜻의 표현을 고르세요.",
        options: ["手間がかかります", "都合がつきます", "手が空きます", "目を通します"], correct: 1,
        explanation: "특정 일정이 가능하다는 뜻은 都合がつく입니다.",
      },
      {
        id: "q2", kind: "input", expressionId: "pe-020",
        context: "このデータは一つずつ確認しなければなりません。自動ではできないので、とても（　）。",
        prompt: "‘손이 많이 갑니다’가 되도록 일본어로 쓰세요.",
        accepted: ["手間がかかります"], answer: "手間がかかります",
        explanation: "하나씩 확인해야 해 시간과 노력이 많이 드는 상황은 手間がかかります입니다.",
      },
      {
        id: "q3", kind: "choice", expressionId: "pe-021",
        context: "明日の会議で新しい案を説明します。資料は短いので、会議の前に一度（　）ください。細かい確認は会議中に行います。",
        prompt: "전체 내용을 먼저 훑어보라는 표현을 고르세요.",
        options: ["手を空けて", "目を通して", "都合をつけて", "手間をかけて"], correct: 1,
        explanation: "세부 검토 전에 자료 전체를 한 번 읽어보는 것은 目を通す입니다.",
      },
      {
        id: "q4", kind: "input", expressionId: "pe-022",
        context: "私は今、急ぎのメールを書いています。あと十分で終わります。（　）、その箱を運ぶのを手伝います。",
        prompt: "‘손이 비면’에 해당하는 완성된 표현을 일본어로 쓰세요.",
        accepted: ["手が空いたら"], answer: "手が空いたら",
        explanation: "현재 일이 끝나 여유가 생기면 돕겠다는 문맥이므로 手が空いたら가 알맞습니다.",
      },
      {
        id: "q5", kind: "choice", expressionId: "pe-023",
        context: "上司：この資料を今日中に確認してください。私：（　）。確認後、すぐにご連絡します。",
        prompt: "상사의 지시를 정중하게 받아들이는 응답을 고르세요.",
        options: ["お待たせしました", "承知しました", "お先に失礼します", "気が合います"], correct: 1,
        explanation: "업무 지시를 이해하고 수락하는 정중한 응답은 承知しました입니다.",
      },
      {
        id: "q6", kind: "input", expressionId: "pe-024",
        context: "受付で申込書を書きました。住所の欄が分からないので、係の人に「ここを確認して（　）」と頼みました。",
        prompt: "‘확인해 주실 수 있습니까?’가 되도록 정중한 표현을 쓰세요.",
        accepted: ["いただけますか"], answer: "いただけますか",
        explanation: "상대에게 확인 행동을 정중히 부탁하므로 て형 뒤에 いただけますか를 붙입니다.",
      },
    ],
  }),
  exam({
    id: "practical-high-01", difficulty: "high", set: 1, title: "문단 독해 A",
    guide: "한 문단의 작업 과정을 읽고 복합동사와 관용적 결합을 해석합니다.",
    passage: "新しい案内文を任された佐藤さんは、内容に責任を持つため、提出前に何度も書き直した。集めた情報を全部使い切るのではなく、読み手が大切な点を頭に入れやすい順番に並べた。すぐには提出せず、一日間を置いてから読み返すと、説明が足りない部分にも気づいた。最後は利用者の意見を確かめるため、実際に現場へ足を運んだ。",
    questions: [
      {
        id: "q1", kind: "choice", expressionId: "pe-025",
        prompt: "「何度も書き直した」와 가장 가까운 뜻을 고르세요.",
        options: ["여러 번 고쳐 썼다", "전부 외웠다", "직접 찾아갔다", "잠시 미루었다"], correct: 0,
        explanation: "書き直す는 이미 쓴 내용을 다시 고쳐 쓰는 동작입니다.",
      },
      {
        id: "q2", kind: "input", expressionId: "pe-027",
        prompt: "사토 씨가 내용에 대해 끝까지 책임감을 갖는다는 표현을 본문에서 그대로 쓰세요.",
        accepted: ["責任を持つ"], answer: "責任を持つ",
        explanation: "본문의 内容に責任を持つ가 맡은 내용에 책임감을 갖는다는 뜻입니다.",
      },
      {
        id: "q3", kind: "choice", expressionId: "pe-026",
        prompt: "본문에서 使い切る가 나타내는 의미를 고르세요.",
        options: ["필요한 것만 고르다", "남김없이 전부 쓰다", "다시 검토하다", "순서를 바꾸다"], correct: 1,
        explanation: "使い切る는 자원이나 물건을 남김없이 끝까지 쓰는 뜻입니다.",
      },
      {
        id: "q4", kind: "input", expressionId: "pe-029",
        prompt: "‘중요한 점을 기억해 두기 쉽다’에 쓰인 관용 표현의 기본형을 쓰세요.",
        accepted: ["頭に入れる"], answer: "頭に入れる",
        explanation: "정보를 이해해 기억해 두는 관용 표현은 頭に入れる입니다.",
      },
      {
        id: "q5", kind: "choice", expressionId: "pe-028",
        prompt: "사토 씨가 一日間を置いた 이유로 가장 적절한 것을 고르세요.",
        options: ["자료를 모두 버리기 위해", "시간을 둔 뒤 새 시각으로 다시 보기 위해", "현장 방문을 취소하기 위해", "마감에 늦기 위해"], correct: 1,
        explanation: "間を置く는 일정한 시간을 둔다는 뜻이며, 뒤의 재검토 과정과 이어집니다.",
      },
      {
        id: "q6", kind: "input", expressionId: "pe-030",
        prompt: "‘일부러 현장에 직접 갔다’는 뜻의 표현을 본문에서 기본형으로 쓰세요.",
        accepted: ["足を運ぶ"], answer: "足を運ぶ",
        explanation: "시간과 노력을 들여 현장에 직접 찾아가는 것은 足を運ぶ입니다.",
      },
    ],
  }),
  exam({
    id: "practical-high-02", difficulty: "high", set: 2, title: "문단 독해 B",
    guide: "업무 관계와 대인 표현이 이어지는 문단에서 의미와 높임의 방향을 판단합니다.",
    passage: "田中さんは業界で顔が広く、新しい取引先を紹介してくれた。担当者とは趣味も似ていて気が合い、昼に入った店の料理も二人の口に合ったので、会話が自然に進んだ。条件を確認すると話がまとまり、私は「明日、もう一度ご連絡してもよろしいでしょうか」と尋ねた。翌日、電話で「いつもお世話になっております」と挨拶してから、最終確認を行った。",
    questions: [
      {
        id: "q1", kind: "choice", expressionId: "pe-031",
        prompt: "본문의 顔が広い가 뜻하는 것을 고르세요.",
        options: ["얼굴이 크다", "아는 사람이 많다", "표정이 밝다", "말을 많이 한다"], correct: 1,
        explanation: "顔が広い는 여러 분야에 아는 사람이 많다는 관용구입니다.",
      },
      {
        id: "q2", kind: "input", expressionId: "pe-032",
        prompt: "담당자와 취미·성격이 잘 맞았다는 관용 표현의 기본형을 쓰세요.",
        accepted: ["気が合う"], answer: "気が合う",
        explanation: "사람끼리 성격이나 취향이 잘 맞는 것은 気が合う입니다.",
      },
      {
        id: "q3", kind: "choice", expressionId: "pe-033",
        prompt: "「料理も二人の口に合った」의 뜻으로 가장 알맞은 것을 고르세요.",
        options: ["두 사람의 입맛에 맞았다", "음식이 늦게 나왔다", "두 사람이 같은 것을 주문했다", "음식값을 나누었다"], correct: 0,
        explanation: "口に合う는 음식이 먹는 사람의 취향에 맞는다는 뜻입니다.",
      },
      {
        id: "q4", kind: "input", expressionId: "pe-034",
        prompt: "조건을 확인한 뒤 협의가 결론에 이르렀다는 표현의 기본형을 쓰세요.",
        accepted: ["話がまとまる"], answer: "話がまとまる",
        explanation: "대화나 교섭이 정리되어 합의에 이르는 것은 話がまとまる입니다.",
      },
      {
        id: "q5", kind: "choice", expressionId: "pe-036",
        prompt: "「ご連絡してもよろしいでしょうか」에서 허락을 구하는 사람은 누구입니까?",
        options: ["말하는 사람이 연락해도 되는지 묻는다", "상대에게 지금 연락하라고 명령한다", "상대가 연락하지 않아도 된다고 말한다", "다나카 씨가 대신 연락한다고 말한다"], correct: 0,
        explanation: "～てもよろしいでしょうか는 말하는 사람이 어떤 행동을 해도 되는지 정중히 허락을 구합니다.",
      },
      {
        id: "q6", kind: "input", expressionId: "pe-035",
        prompt: "거래 관계가 이어지는 상대에게 전화 첫인사로 쓴 표현을 본문에서 그대로 쓰세요.",
        accepted: ["いつもお世話になっております", "お世話になっております"], answer: "お世話になっております",
        explanation: "거래처와 현재 관계가 이어지고 있음을 전제로 하는 정형 인사는 お世話になっております입니다.",
      },
    ],
  }),
]);

function normalizeInput(value = "") {
  return String(value)
    .normalize("NFKC")
    .replace(/[\s\u3000。、，,.！？!?「」『』（）()]/gu, "")
    .trim();
}

export function publicPracticalCatalog() {
  return practicalExpressions.map((item) => ({ ...item }));
}

export function publicPracticalExam(item) {
  return {
    id: item.id,
    difficulty: item.difficulty,
    set: item.set,
    title: item.title,
    guide: item.guide,
    passage: item.passage || "",
    questions: item.questions.map(({ correct, accepted, answer, explanation, ...publicQuestion }) => publicQuestion),
  };
}

export function gradePracticalExam(item, answers = {}) {
  const expressionById = new Map(practicalExpressions.map((entry) => [entry.id, entry]));
  const details = item.questions.map((itemQuestion) => {
    const response = answers[itemQuestion.id] ?? "";
    const correct = itemQuestion.kind === "choice"
      ? Number(response) === itemQuestion.correct
      : itemQuestion.accepted.some((accepted) => normalizeInput(response) === normalizeInput(accepted));
    const correctAnswer = itemQuestion.kind === "choice"
      ? itemQuestion.options[itemQuestion.correct]
      : itemQuestion.answer;
    return {
      id: itemQuestion.id,
      expressionId: itemQuestion.expressionId,
      response: String(response),
      correct,
      correctOption: itemQuestion.kind === "choice" ? itemQuestion.correct : null,
      correctAnswer,
      explanation: itemQuestion.explanation,
      expression: expressionById.get(itemQuestion.expressionId),
    };
  });
  const score = details.filter((detail) => detail.correct).length;
  return {
    score,
    total: details.length,
    accuracy: Math.round((score / details.length) * 100),
    passed: score / details.length >= 0.7,
    details,
  };
}

export function validatePracticalContent() {
  const errors = [];
  const expressionIds = new Set();
  for (const item of practicalExpressions) {
    if (expressionIds.has(item.id)) errors.push(`duplicate expression id: ${item.id}`);
    expressionIds.add(item.id);
    for (const field of ["expression", "reading", "meaning", "category", "difficulty", "pattern", "note", "example", "exampleRuby", "exampleMeaning"]) {
      if (!String(item[field] || "").trim()) errors.push(`${item.id}: missing ${field}`);
    }
    if (!practicalCategoryLabels[item.category]) errors.push(`${item.id}: invalid category`);
    if (!practicalDifficultyLabels[item.difficulty]) errors.push(`${item.id}: invalid difficulty`);
  }

  const examIds = new Set();
  const covered = new Map();
  for (const itemExam of practicalExams) {
    if (examIds.has(itemExam.id)) errors.push(`duplicate exam id: ${itemExam.id}`);
    examIds.add(itemExam.id);
    if (!practicalDifficultyLabels[itemExam.difficulty]) errors.push(`${itemExam.id}: invalid difficulty`);
    if (itemExam.questions.length !== 6) errors.push(`${itemExam.id}: expected 6 questions`);
    if (itemExam.difficulty === "high" && String(itemExam.passage || "").length < 120) errors.push(`${itemExam.id}: high passage is too short`);
    for (const itemQuestion of itemExam.questions) {
      if (!expressionIds.has(itemQuestion.expressionId)) errors.push(`${itemExam.id}/${itemQuestion.id}: missing expression`);
      covered.set(itemQuestion.expressionId, (covered.get(itemQuestion.expressionId) || 0) + 1);
      if (!["choice", "input"].includes(itemQuestion.kind)) errors.push(`${itemExam.id}/${itemQuestion.id}: invalid kind`);
      if (itemQuestion.kind === "choice" && (itemQuestion.options.length !== 4 || itemQuestion.correct < 0 || itemQuestion.correct > 3)) {
        errors.push(`${itemExam.id}/${itemQuestion.id}: invalid choice`);
      }
      if (itemQuestion.kind === "input" && (!itemQuestion.accepted?.length || !itemQuestion.answer)) {
        errors.push(`${itemExam.id}/${itemQuestion.id}: invalid input`);
      }
    }
  }
  for (const id of expressionIds) {
    if (covered.get(id) !== 1) errors.push(`${id}: exam coverage ${covered.get(id) || 0}`);
  }
  return {
    ok: errors.length === 0,
    expressions: practicalExpressions.length,
    exams: practicalExams.length,
    byCategory: Object.fromEntries(Object.keys(practicalCategoryLabels).map((category) => [
      category,
      practicalExpressions.filter((item) => item.category === category).length,
    ])),
    byDifficulty: Object.fromEntries(Object.keys(practicalDifficultyLabels).map((difficulty) => [
      difficulty,
      practicalExpressions.filter((item) => item.difficulty === difficulty).length,
    ])),
    errors,
  };
}
