import { addReview, bumpRevision, exportCompatibility, getCard, openDatabase, projectRoot, saveCard, verifyCompatibility, withTransaction } from "../data/store.mjs";
import { seedCards } from "./week01-04.mjs";

const args = process.argv.slice(2);
const deckIndex = args.indexOf("--deck");
const requestedDeck = deckIndex >= 0 ? args[deckIndex + 1] : "kanji";
const preserveProgress = args.includes("--preserve-progress");
const dayTags = new Set(args.filter((arg) => /^day\d{3}$/u.test(arg)));
if (!new Set(["vocabulary", "kanji", "grammar"]).has(requestedDeck) || !dayTags.size) {
  throw new Error("Usage: node refresh-unlearned-reviewed-cards.mjs [--deck vocabulary|kanji|grammar] [--preserve-progress] day002 day003 ...");
}

const replacements = seedCards().filter((card) => card.deck === requestedDeck && card.tags.some((tag) => dayTags.has(tag)));
const db = openDatabase();
try {
  const progressFields = ["state", "interval", "ease", "due", "reps", "lapses", "last_review", "taught_at", "first_test_at", "last_error_type", "suspended"];
  const progressBefore = new Map();
  withTransaction(db, () => {
    for (const replacement of replacements) {
      const existing = getCard(db, replacement.id);
      if (!existing) throw new Error(`${replacement.id}: existing card not found`);
      if (!preserveProgress && (existing.state !== "new" || existing.taught_at || existing.first_test_at)) throw new Error(`${replacement.id}: learned card cannot be refreshed without --preserve-progress`);
      progressBefore.set(existing.id, Object.fromEntries(progressFields.map((field) => [field, existing[field]])));
      saveCard(db, { ...existing, front: replacement.front, back: replacement.back, tags: replacement.tags, source: replacement.source });
    }
    addReview(db, { event: "content_refresh", date: new Date().toISOString().slice(0, 10), payload: { ids: replacements.map((card) => card.id), reason: `${requestedDeck} reviewed-content refresh` } });
    bumpRevision(db);
  });
  for (const id of progressBefore.keys()) {
    const refreshed = getCard(db, id);
    const after = Object.fromEntries(progressFields.map((field) => [field, refreshed[field]]));
    if (JSON.stringify(after) !== JSON.stringify(progressBefore.get(id))) throw new Error(`${id}: progress changed during content refresh`);
  }
  const exports = exportCompatibility(db, { root: projectRoot });
  const verified = verifyCompatibility(db, { root: projectRoot });
  console.log(JSON.stringify({ ok: true, updated: replacements.length, progress_preserved: true, exports, verified }, null, 2));
} finally {
  db.close();
}
