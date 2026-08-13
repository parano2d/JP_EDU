function stableHash(value) {
  let hash = 2166136261;
  for (const character of String(value)) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function arrangePracticeOptions(step, cardId, run = 1) {
  const source = step.optionPool?.length >= 4 ? step.optionPool : step.options || [];
  const correct = source.find((option) => option.id === step.correctOptionId);
  if (!correct) return (step.options || []).slice(0, 4);

  const distractors = source.filter((option) => option.id !== step.correctOptionId);
  if (distractors.length < 3) return (step.options || []).slice(0, 4);

  const attempt = Math.max(1, Number(run) || 1);
  const poolOffset = (stableHash(`${cardId}|${step.id}|pool`) + attempt - 1) % distractors.length;
  const selectedDistractors = Array.from({ length: 3 }, (_, index) => distractors[(poolOffset + index) % distractors.length]);
  const orderedDistractors = [...selectedDistractors].sort((left, right) =>
    stableHash(`${cardId}|${step.id}|${attempt}|${left.id}`) - stableHash(`${cardId}|${step.id}|${attempt}|${right.id}`),
  );
  const correctPosition = (stableHash(`${cardId}|${step.id}|position`) + attempt - 1) % 4;
  const arranged = [...orderedDistractors];
  arranged.splice(correctPosition, 0, correct);
  return arranged;
}
