export const textAssessments = Object.freeze([
  {
    id: "baseline-n3",
    title: "N3 텍스트 기초 진단",
    requiredDay: 0,
    timeGuide: "권장 8분",
    passage: "来月、会社の近くに新しい図書館ができます。平日は夜九時まで開いているので、仕事が終わったあとでも利用できます。ただし、土曜日は午後六時に閉まり、日曜日は休みです。私は日本語の勉強に使う本を借りたいので、来月から週に二回ぐらい通うつもりです。",
    questions: [
      { id: "q1", prompt: "도서관에 갈 수 없는 때는 언제입니까?", options: ["평일 밤 8시", "토요일 오후 5시", "일요일", "평일 퇴근 후"], correct: 2, explanation: "日曜日は休みです라고 했으므로 일요일에는 이용할 수 없습니다." },
      { id: "q2", prompt: "글쓴이가 도서관에 가려는 주된 목적은 무엇입니까?", options: ["회사 회의", "일본어 책 대출", "주말 운동", "친구와 식사"], correct: 1, explanation: "日本語の勉強に使う本を借りたい가 직접적인 목적입니다." },
      { id: "q3", prompt: "글쓴이는 앞으로 얼마나 자주 갈 예정입니까?", options: ["매일", "주 1회", "주 2회 정도", "월 2회"], correct: 2, explanation: "週に二回ぐらい通うつもりです라고 했습니다." },
    ],
  },
  {
    id: "checkpoint-20",
    title: "DAY 20 미니 실전",
    requiredDay: 20,
    timeGuide: "권장 10분",
    passage: "山田さんへ。明日の会議は午前十時からの予定でしたが、部長が出張から戻る時間が遅くなったため、午後二時からに変更します。会議室は同じです。午前中に使う予定だった資料は、昼休みまでに受付へ持ってきてください。参加できない場合は、今日の五時までに佐藤へ連絡してください。",
    questions: [
      { id: "q1", prompt: "회의는 언제 시작합니까?", options: ["오늘 오후 2시", "내일 오전 10시", "내일 오후 2시", "내일 오후 5시"], correct: 2, explanation: "午前十時から에서 午後二時から로 변경되었습니다." },
      { id: "q2", prompt: "자료는 언제까지 가져가야 합니까?", options: ["오늘 5시", "내일 점심시간까지", "회의 시작 후", "출장 전"], correct: 1, explanation: "昼休みまでに受付へ持ってきてください라고 했습니다." },
      { id: "q3", prompt: "참석할 수 없을 때 누구에게 연락합니까?", options: ["山田", "部長", "受付", "佐藤"], correct: 3, explanation: "参加できない場合は…佐藤へ連絡이라고 안내했습니다." },
    ],
  },
  {
    id: "checkpoint-40",
    title: "DAY 40 미니 실전",
    requiredDay: 40,
    timeGuide: "권장 10분",
    passage: "最近、駅まで自転車で行くようにしています。以前はバスを利用していましたが、朝は道路が混んでいて、駅に着く時間が日によって違いました。自転車なら十五分ほどで着くうえ、少し運動にもなります。雨の日は今までどおりバスに乗りますが、天気のいい日はできるだけ自転車を使うつもりです。",
    questions: [
      { id: "q1", prompt: "글쓴이가 버스 이용을 줄인 이유는 무엇입니까?", options: ["요금이 올랐기 때문에", "정류장이 멀기 때문에", "도착 시간이 일정하지 않았기 때문에", "자전거를 살 수 없었기 때문에"], correct: 2, explanation: "道路が混んでいて、着く時間が日によって違った 점이 이유입니다." },
      { id: "q2", prompt: "자전거의 장점으로 언급되지 않은 것은?", options: ["15분 정도면 도착", "운동이 됨", "비 오는 날도 편리함", "날씨 좋은 날 이용 가능"], correct: 2, explanation: "비 오는 날에는 지금까지처럼 버스를 탄다고 했습니다." },
      { id: "q3", prompt: "앞으로의 계획으로 맞는 것은?", options: ["항상 버스만 탄다", "항상 자전거만 탄다", "날씨에 따라 교통수단을 바꾼다", "역까지 걸어간다"], correct: 2, explanation: "맑은 날은 자전거, 비 오는 날은 버스를 이용할 계획입니다." },
    ],
  },
  {
    id: "checkpoint-60",
    title: "DAY 60 미니 실전",
    requiredDay: 60,
    timeGuide: "권장 12분",
    passage: "店長は、新しい商品をすぐにたくさん注文するのではなく、まず少ない数を店に置くことにしました。売れるかどうかは、季節や客の年齢によっても変わるからです。一週間、お客さんの反応を記録してから、注文する数を決めます。そのため、店員は商品について聞かれた内容もノートに書かなければなりません。",
    questions: [
      { id: "q1", prompt: "점장이 처음부터 많이 주문하지 않는 이유는?", options: ["상품 가격을 모르기 때문에", "판매 반응이 조건에 따라 달라지기 때문에", "점원이 부족하기 때문에", "가게가 문을 닫기 때문에"], correct: 1, explanation: "계절과 고객 연령에 따라 판매 여부가 달라질 수 있기 때문입니다." },
      { id: "q2", prompt: "주문 수량은 언제 결정합니까?", options: ["상품을 받기 전", "하루 뒤", "일주일간 반응을 기록한 뒤", "계절이 끝난 뒤"], correct: 2, explanation: "一週間、お客さんの反応を記録してから라고 했습니다." },
      { id: "q3", prompt: "점원이 기록해야 하는 것은 무엇입니까?", options: ["출근 시간만", "고객이 상품에 관해 질문한 내용", "점장의 출장 일정", "다른 가게의 가격만"], correct: 1, explanation: "商品について聞かれた内容もノートに書く 의무가 있습니다." },
    ],
  },
  {
    id: "checkpoint-80",
    title: "DAY 80 미니 실전",
    requiredDay: 80,
    timeGuide: "권장 12분",
    passage: "外国語を勉強するとき、分からない言葉を全部すぐ辞書で調べる人がいます。もちろん正確な意味を知ることは大切ですが、毎回調べていると文章の流れが分からなくなることもあります。私は、まず前後の文から意味を考え、重要そうな言葉だけ後で確認するようにしています。そのほうが読む速度を落とさずに、内容も理解しやすいと感じるからです。",
    questions: [
      { id: "q1", prompt: "글쓴이가 지적하는 문제는 무엇입니까?", options: ["사전이 비싸다", "모든 단어를 바로 찾으면 글의 흐름을 놓칠 수 있다", "외국어 문장이 너무 짧다", "중요한 단어가 없다"], correct: 1, explanation: "毎回調べていると文章の流れが分からなくなることもある라고 설명합니다." },
      { id: "q2", prompt: "글쓴이가 먼저 하는 일은?", options: ["모든 단어를 암기한다", "문장을 번역기에 넣는다", "앞뒤 문맥으로 뜻을 생각한다", "읽기를 중단한다"], correct: 2, explanation: "まず前後の文から意味を考え라고 했습니다." },
      { id: "q3", prompt: "글쓴이의 방법이 좋은 이유는?", options: ["읽는 속도와 내용 이해를 함께 유지하기 쉽다", "사전을 전혀 사용하지 않아도 된다", "문법 공부가 필요 없어진다", "모든 단어의 뜻을 즉시 알 수 있다"], correct: 0, explanation: "読む速度を落とさずに、内容も理解しやすい가 핵심입니다." },
    ],
  },
  {
    id: "checkpoint-100",
    title: "DAY 100 1회독 종합",
    requiredDay: 100,
    timeGuide: "권장 15분",
    passage: "市では、駅前の広場をもっと利用しやすくするため、市民から意見を集めました。子どもが遊べる場所を増やしてほしいという意見が多かった一方で、静かに休める場所も必要だという声がありました。そこで、広場の中央にはイベントに使える空間を残し、東側には遊具、西側には木とベンチを置く計画が作られました。工事中も駅への道は通れますが、自転車置き場は二か月間、北口へ移されます。",
    questions: [
      { id: "q1", prompt: "광장 계획에서 서로 다른 요구를 어떻게 반영했습니까?", options: ["광장 전체를 놀이터로 만든다", "행사 공간·놀이 공간·휴식 공간을 나눈다", "모든 나무를 없앤다", "역으로 가는 길을 막는다"], correct: 1, explanation: "중앙 행사 공간, 동쪽 놀이기구, 서쪽 나무와 벤치로 요구를 나누어 반영했습니다." },
      { id: "q2", prompt: "공사 중에도 가능한 것은?", options: ["기존 자전거 보관소 사용", "광장 행사 개최", "역으로 가는 길 통행", "새 놀이기구 이용"], correct: 2, explanation: "工事中も駅への道は通れます라고 명시되어 있습니다." },
      { id: "q3", prompt: "자전거 보관소는 어떻게 됩니까?", options: ["영구 폐쇄", "두 달 동안 북쪽 출구로 이동", "서쪽 광장으로 이동", "변경 없음"], correct: 1, explanation: "二か月間、北口へ移されます가 정답입니다." },
    ],
  },
]);

export function publicAssessment(assessment) {
  return {
    id: assessment.id,
    title: assessment.title,
    requiredDay: assessment.requiredDay,
    timeGuide: assessment.timeGuide,
    passage: assessment.passage,
    questions: assessment.questions.map(({ correct, explanation, ...question }) => question),
  };
}

export function gradeAssessment(assessment, answers = {}) {
  const details = assessment.questions.map((question) => {
    const selected = Number(answers[question.id]);
    return {
      id: question.id,
      selected,
      correct: selected === question.correct,
      correctOption: question.correct,
      explanation: question.explanation,
    };
  });
  return { score: details.filter((item) => item.correct).length, total: details.length, details };
}
