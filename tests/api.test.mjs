import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { seedCards } from "../coach/content/week01-04.mjs";
import { bumpRevision, openDatabase, upsertSeedCard } from "../coach/data/store.mjs";

test("local API keeps a non-login profile and advances isolated SRS data", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "jp-n3-edu-"));
  for (const directory of ["data", "srs", "logs", "navigation", "learning"]) await fs.mkdir(path.join(root, directory), { recursive: true });
  const fixtureDb = path.join(root, "data", "nihongo-coach.db");
  const profilePath = path.join(root, "data", "profile.json");
  const fixtureDatabase = openDatabase({ dbPath: fixtureDb });
  for (const card of seedCards()) upsertSeedCard(fixtureDatabase, card);
  bumpRevision(fixtureDatabase);
  fixtureDatabase.close();
  process.env.NIHONGO_COACH_DB_PATH = fixtureDb;
  process.env.NIHONGO_COACH_PROFILE_PATH = profilePath;
  process.env.NIHONGO_COACH_RUNTIME_ROOT = root;
  const { createServer } = await import(`../server/index.mjs?test=${Date.now()}`);
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const base = `http://127.0.0.1:${address.port}`;
  const request = async (route, body) => {
    const response = await fetch(`${base}${route}`, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const value = await response.json();
    assert.equal(response.status, 200, JSON.stringify(value));
    return value;
  };

  try {
    const overview = await request("/api/overview");
    assert.equal(overview.profile.name, "연구원");
    assert(Number(overview.database.metadata.db_revision) >= 1);
    assert.equal(overview.database.reports.progress.completed, 0);
    assert.equal(overview.database.reports.progress.readyThrough, 100);
    assert.equal(overview.database.reports.errors.unresolved, 0);
    assert.deepEqual(overview.today.learningProgress.byDeck.vocabulary, { completed: 0, total: 40, remaining: 40, complete: false });
    assert.deepEqual(overview.today.learningProgress.byDeck.kanji, { completed: 0, total: 10, remaining: 10, complete: false });
    assert.deepEqual(overview.today.learningProgress.byDeck.grammar, { completed: 0, total: 2, remaining: 2, complete: false });
    assert.deepEqual(overview.today.learningProgress.firstTests, { completed: 0, total: 52, remaining: 52, complete: false });

    const foundation = (await request("/api/foundation")).foundation;
    assert.deepEqual(foundation.modules.map((module) => module.id), ["hiragana", "katakana", "numbers", "calendar", "counters"]);
    const numberSet = foundation.modules.find((module) => module.id === "numbers").sets.find((set) => set.id === "basic");
    const answerById = new Map(numberSet.reference.map((item) => [item.id, item.value]));
    const numberQuestions = await request("/api/foundation/questions?module=numbers&set=basic&mode=full");
    assert.equal(numberQuestions.questions.length, numberSet.total);
    assert.equal("answer" in numberQuestions.questions[0], false);
    const numberResponses = numberQuestions.questions.map((question, index) => ({
      itemId: question.id,
      response: index === 0 ? "모름" : answerById.get(question.id),
      elapsedMs: 1200,
    }));
    const numberResult = await request("/api/foundation", { moduleId: "numbers", setId: "basic", mode: "full", responses: numberResponses });
    assert.equal(numberResult.result.correct, numberSet.total - 1);
    assert.equal(numberResult.foundation.modules.find((module) => module.id === "numbers").sets.find((set) => set.id === "basic").latest.weakCount, 1);
    const weakQuestions = await request("/api/foundation/questions?module=numbers&set=basic&mode=weak");
    assert.equal(weakQuestions.questions.length, 1);
    const weakResult = await request("/api/foundation", {
      moduleId: "numbers", setId: "basic", mode: "weak",
      responses: weakQuestions.questions.map((question) => ({ itemId: question.id, response: answerById.get(question.id), elapsedMs: 900 })),
    });
    assert.equal(weakResult.result.accuracy, 100);
    assert.equal(weakResult.foundation.modules.find((module) => module.id === "numbers").sets.find((set) => set.id === "basic").latest.weakCount, 0);
    const overviewAfterFoundation = await request("/api/overview");
    assert.equal(overviewAfterFoundation.course.completed, 0);

    const profile = await request("/api/profile", { name: "연구원", goal: "N3 100일 1회독", focus: "어휘·문법", password: "ignored" });
    assert.equal(profile.profile.name, "연구원");
    assert.equal(profile.profile.goal, "N3 100일 1회독");
    assert.equal(typeof profile.profile.id, "number");
    assert.equal(profile.profile.password, undefined);

    let current = overview;
    let teachingCount = 0;
    while (current.nextAction?.kind === "teach" && teachingCount < 10) {
      assert(current.nextAction.card.back);
      assert.equal(current.nextAction.card.practice.steps.length, 3);
      for (const step of current.nextAction.card.practice.steps) {
        assert.equal(step.options.length, 4);
        assert(step.options.some((option) => option.id === step.correctOptionId));
      }
      const introduced = await request("/api/teach", { id: current.nextAction.card.id, date: current.date });
      current = introduced.overview;
      teachingCount++;
    }
    assert(teachingCount >= 6);
    assert.equal(current.nextAction.kind, "test");
    assert.equal(current.nextAction.card.firstTestFacet, "reading");
    assert(current.nextAction.card.prompt);
    assert(["input", "choice", "order"].includes(current.nextAction.card.prompt.kind));
    assert(current.nextAction.card.prompt.hint);
    assert(!("back" in current.nextAction.card));
    assert(!("acceptedAnswers" in current.nextAction.card.prompt));

    const answer = await request(`/api/cards/${current.nextAction.card.id}/answer?facet=${current.nextAction.card.firstTestFacet}`);
    assert.match(answer.back, /히라가나 읽기|정답|핵심 단어|자연스러운 표현/);
    assert(answer.test.acceptedAnswers.length > 0);
    assert.equal(answer.test.mode, current.nextAction.card.prompt.mode);
    const checked = await request("/api/check", {
      id: current.nextAction.card.id,
      response: answer.test.acceptedAnswers[0],
      selectedOptionId: answer.test.correctOptionId,
      firstActionMs: 2_000,
      elapsedMs: 5_000,
      hintUsed: false,
      facet: current.nextAction.card.firstTestFacet,
    });
    assert.equal(checked.assessment.correct, true);
    assert.equal(checked.assessment.rating, "good");
    assert.match(checked.assessment.reason, /한 번 더 확인/u);

    const rated = await request("/api/rate", {
      id: current.nextAction.card.id,
      rating: "good",
      date: current.date,
      facet: current.nextAction.card.firstTestFacet,
    });
    current = rated.overview;
    assert.equal(current.nextAction.kind, "teach");
    assert(current.nextAction.card.back);
    assert.equal(current.nextAction.card.practice.steps.length, 3);
    const taught = await request("/api/teach", { id: current.nextAction.card.id, date: current.date });
    assert.equal(taught.result.card.state, "learning");
    assert(["teach", "test"].includes(taught.overview.nextAction.kind));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});
