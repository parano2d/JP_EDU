export function dateFromIso(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error(`Invalid date: ${iso}`);
  return new Date(`${iso}T00:00:00Z`);
}

export function iso(date) {
  return date.toISOString().slice(0, 10);
}

export function isStudyDay(dateOrIso) {
  const date = typeof dateOrIso === "string" ? dateFromIso(dateOrIso) : dateOrIso;
  const day = date.getUTCDay();
  return day >= 1 && day <= 5;
}

export function nextStudyDate(fromIso, studyDays) {
  let cursor = dateFromIso(fromIso);
  let remaining = studyDays;
  if (remaining === 0 && isStudyDay(cursor)) return iso(cursor);
  while (remaining > 0 || !isStudyDay(cursor)) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (isStudyDay(cursor) && remaining > 0) remaining--;
  }
  return iso(cursor);
}

export function cardWeek(card) {
  const tag = (card.tags || []).find((item) => /^week\d{2}$/.test(item));
  return tag ? Number(tag.slice(4)) : null;
}

export function cardDay(card) {
  const tag = (card.tags || []).find((item) => /^day\d{3}$/.test(item));
  return tag ? Number(tag.slice(3)) : null;
}

function adaptiveLimits(settings, reviewLoad, accuracy) {
  if (accuracy.count > 0 && accuracy.average < 70) {
    return { vocabulary: 0, kanji: 0, grammar: 0, reason: `최근 정답률 ${accuracy.average.toFixed(1)}%로 70% 미만: 신규 중단` };
  }
  if (reviewLoad >= settings.review_backlog_hard_limit) {
    return { vocabulary: 0, kanji: 0, grammar: 0, reason: `복습 ${reviewLoad}개가 하드 한도 ${settings.review_backlog_hard_limit}개 이상` };
  }
  if (reviewLoad >= settings.review_backlog_soft_limit) {
    return {
      vocabulary: settings.new_vocab_floor,
      kanji: settings.new_kanji_floor,
      grammar: settings.new_grammar_per_day,
      reason: `복습 ${reviewLoad}개로 소프트 한도 도달: 신규 단어 ${settings.new_vocab_floor}개·한자 ${settings.new_kanji_floor}자로 축소`,
    };
  }
  const expansionReady = accuracy.count >= settings.adaptive_expand_min_sessions
    && accuracy.average >= settings.adaptive_expand_accuracy
    && reviewLoad <= Math.floor(settings.review_backlog_soft_limit / 2);
  if (expansionReady) {
    return {
      vocabulary: settings.new_vocab_max,
      kanji: settings.new_kanji_max,
      grammar: settings.new_grammar_per_day,
      reason: `최근 ${accuracy.count}회 평균 ${accuracy.average.toFixed(1)}%, 복습 ${reviewLoad}개: 신규 단어 ${settings.new_vocab_max}개·한자 ${settings.new_kanji_max}자로 확대`,
    };
  }
  const accuracyReason = accuracy.count
    ? `최근 ${accuracy.count}회 평균 ${accuracy.average.toFixed(1)}%`
    : "정규 수업 정답률 표본 없음";
  return {
    vocabulary: settings.new_vocab_per_day,
    kanji: settings.new_kanji_per_day,
    grammar: settings.new_grammar_per_day,
    reason: `${accuracyReason}, 복습 ${reviewLoad}개: 기본 단어 ${settings.new_vocab_per_day}개·한자 ${settings.new_kanji_per_day}자`,
  };
}

export function buildDueSelection({ cards, settings, date, currentWeek, accuracy, curriculumDay = null }) {
  const current = dateFromIso(date);
  if (!isStudyDay(current)) {
    return {
      study_day: false,
      reviews: [],
      firstTests: [],
      studyCards: [],
      testCards: [],
      adaptive: { vocabulary: 0, kanji: 0, grammar: 0, reason: "토·일요일은 예약 학습 없음" },
    };
  }

  // 이전 일차의 만기 카드는 계속 복습하되, 아직 열리지 않은 미래 일차는
  // 신규·첫 테스트·복습 모두 보류한다. 잘못 선행된 기록도 삭제하지 않고
  // 해당 일차가 실제로 열릴 때 다시 이어진다.
  const eligible = cards.filter((card) => {
    if (card.suspended || card.due > date) return false;
    const day = cardDay(card);
    return curriculumDay === null || day === null || day <= curriculumDay;
  });
  const reviews = eligible
    .filter((card) => card.state === "review" || card.state === "relearning")
    .sort((a, b) => a.due.localeCompare(b.due) || b.lapses - a.lapses || a.id.localeCompare(b.id));
  const firstTests = eligible
    .filter((card) => card.state === "learning")
    .sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id));
  const newCandidates = curriculumDay
    ? cards.filter((card) => {
        if (card.suspended || card.state !== "new") return false;
        const day = cardDay(card);
        return day === curriculumDay || (day === null && !["vocabulary", "kanji", "grammar"].includes(card.deck));
      })
    : eligible.filter((card) => card.state === "new");
  const newPool = newCandidates
    .filter((card) => {
      if (!["vocabulary", "kanji", "grammar"].includes(card.deck)) return true;
      return (card.tags || []).includes("content-reviewed");
    })
    .filter((card) => {
      const week = cardWeek(card);
      return week === null || week <= currentWeek;
    })
    .sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id));

  const reviewLoad = reviews.length + firstTests.length;
  const day = current.getUTCDay();
  const adaptive = adaptiveLimits(settings, reviewLoad, accuracy);
  let studyCards = [];
  if (day >= 1 && day <= 5) {
    studyCards = [
      ...newPool.filter((card) => card.deck === "vocabulary").slice(0, adaptive.vocabulary),
      ...newPool.filter((card) => card.deck === "kanji").slice(0, adaptive.kanji),
      ...newPool.filter((card) => card.deck === "grammar").slice(0, adaptive.grammar),
    ];
    if (day === 5) {
      studyCards.push(...newPool
      .filter((card) => card.deck === "line_error" && !(card.tags || []).includes("sample"))
      .slice(0, settings.friday_new_line_errors));
      adaptive.reason += "; 금요일은 주간 엄격 테스트와 실제 LINE 오답 추가";
    }
  }

  return {
    study_day: true,
    reviews,
    firstTests,
    studyCards,
    testCards: [...reviews, ...firstTests],
    adaptive,
  };
}
