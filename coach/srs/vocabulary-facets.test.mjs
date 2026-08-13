import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { seedCards } from "../content/week01-04.mjs";
import {
  addReview,
  beginVocabularyFirstTests,
  ensureVocabularyFacets,
  getVocabularyFacets,
  openDatabase,
  saveCard,
  setSettings,
  setVocabularyFacetState,
  vocabularyFacetProgress,
  withTransaction,
} from "../data/store.mjs";

test("a 40-word lesson can finish all three count-spaced facets without a queue deadlock", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nihongo-facets-"));
  const db = openDatabase({ dbPath: path.join(root, "data", "coach.db") });
  try {
    const cards = seedCards().filter((card) => card.deck === "vocabulary").slice(0, 40);
    withTransaction(db, () => {
      setSettings(db, {});
      for (const card of cards) {
        saveCard(db, card);
        ensureVocabularyFacets(db, card);
      }
    });

    const untaught = [...cards];
    const taught = [];
    let facetReviews = 0;
    let guard = 0;
    while (guard++ < 400) {
      let eligible = taught
        .map((card) => ({ card, progress: vocabularyFacetProgress(db, card.id) }))
        .find((item) => item.progress.current?.eligible);

      if (!eligible && untaught.length === 0) {
        eligible = taught
          .map((card) => ({ card, progress: vocabularyFacetProgress(db, card.id) }))
          .filter((item) => item.progress.current?.status === "pending")
          .sort((left, right) => (right.progress.current.processedOtherWords / right.progress.current.requiredGap)
            - (left.progress.current.processedOtherWords / left.progress.current.requiredGap))
          .find((item) => item.progress.current.processedOtherWords >= Math.ceil(item.progress.current.requiredGap * 0.4));
      }

      if (eligible) {
        const { card, progress } = eligible;
        assert(progress.current.processedOtherWords >= Math.ceil(progress.current.requiredGap * 0.4));
        withTransaction(db, () => {
          const reviewId = addReview(db, {
            event: "facet_review", date: "2026-07-29", card_id: card.id, rating: "good",
            payload: { facet: progress.current.facet },
          });
          setVocabularyFacetState(db, card.id, progress.current.facet, {
            status: "passed", rating: "good", attempts: 1, passedAt: "2026-07-29",
          });
          const next = vocabularyFacetProgress(db, card.id).current;
          if (next) setVocabularyFacetState(db, card.id, next.facet, { status: "pending", anchorReviewId: reviewId });
        });
        facetReviews++;
        continue;
      }

      const card = untaught.shift();
      if (!card) break;
      withTransaction(db, () => {
        const reviewId = addReview(db, { event: "teach", date: "2026-07-29", card_id: card.id });
        beginVocabularyFirstTests(db, card.id, reviewId);
      });
      taught.push(card);
    }

    const remaining = taught.map((card) => vocabularyFacetProgress(db, card.id)).filter((progress) => !progress.complete).map((progress) => ({
      cardId: progress.cardId,
      facet: progress.current?.facet,
      processed: progress.current?.processedOtherWords,
      required: progress.current?.requiredGap,
    }));
    assert.equal(untaught.length, 0);
    assert.equal(facetReviews, 120, JSON.stringify(remaining));
    assert(taught.every((card) => getVocabularyFacets(db, card.id).every((facet) => facet.status === "passed")));
  } finally {
    db.close();
    await fs.rm(root, { recursive: true, force: true });
  }
});
