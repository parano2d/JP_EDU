import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  addReview,
  bumpRevision,
  ensureVocabularyFacets,
  exportCompatibility,
  getMetadata,
  listCards,
  openDatabase,
  saveWordUsageProfile,
  setMetadata,
  timestampKst,
  validateDatabase,
  verifyCompatibility,
  withTransaction,
} from "../data/store.mjs";
import { buildJmdictMorphologyIndex, lookupJmdictRawPos } from "./jmdict-morphology.mjs";
import { parseTeachingFields, usageProfileFromCard } from "./usage-guides.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const jmdictPath = path.join(here, "vendor", "JMdict.gz");
const dbPath = process.env.NIHONGO_COACH_DB_PATH || path.join(here, "..", "data", "nihongo-coach.db");
const index = buildJmdictMorphologyIndex(jmdictPath);
const db = openDatabase({ dbPath });

try {
  const vocabulary = listCards(db).filter((card) => card.deck === "vocabulary");
  const beforeRevision = Number(getMetadata(db, "db_revision") || 0);
  const summary = { total: vocabulary.length, matchedJmdict: 0, fallback: 0, needsReview: 0, byPos: {}, byMorphology: {} };
  withTransaction(db, () => {
    for (const card of vocabulary) {
      const fields = parseTeachingFields(card.back);
      const rawPos = lookupJmdictRawPos(index, card.front, fields["히라가나 읽기"] || "", fields["품사"] || "");
      const profile = usageProfileFromCard(card, rawPos);
      profile.reviewedAt = timestampKst();
      saveWordUsageProfile(db, profile);
      ensureVocabularyFacets(db, card);
      if (rawPos.length) summary.matchedJmdict++;
      else summary.fallback++;
      if (profile.reviewStatus === "needs-review") summary.needsReview++;
      summary.byPos[profile.posCode] = (summary.byPos[profile.posCode] || 0) + 1;
      summary.byMorphology[profile.morphologyClass] = (summary.byMorphology[profile.morphologyClass] || 0) + 1;
    }
    setMetadata(db, "word_usage_migrated", "1");
    setMetadata(db, "vocabulary_facets_migrated", "1");
    setMetadata(db, "word_usage_profile_version", "2");
    addReview(db, { event: "word_usage_migration", date: timestampKst().slice(0, 10), payload: summary });
    bumpRevision(db);
  });
  const validation = validateDatabase(db);
  exportCompatibility(db, { dbPath });
  const compatibility = verifyCompatibility(db, { dbPath });
  console.log(JSON.stringify({ ok: true, beforeRevision, afterRevision: validation.revision, summary, validation, compatibility }, null, 2));
} finally {
  db.close();
}
