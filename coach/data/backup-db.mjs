import fs from "node:fs";
import path from "node:path";

import {
  courseProgress,
  defaultDbPath,
  listCards,
  openDatabase,
  validateDatabase,
} from "./store.mjs";

function argValue(name, fallback = null) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const source = path.resolve(argValue("--db", defaultDbPath));
const target = path.resolve(argValue("--out"));

if (!target) throw new Error("Usage: node backup-db.mjs --db <source> --out <target>");
if (fs.existsSync(target)) throw new Error(`Refusing to overwrite existing backup: ${target}`);

fs.mkdirSync(path.dirname(target), { recursive: true });

const db = openDatabase({ dbPath: source });
const escapedTarget = target.replaceAll("'", "''");
db.exec(`VACUUM INTO '${escapedTarget}'`);
db.close();

const backup = openDatabase({ dbPath: target });
const cards = listCards(backup);
const progress = courseProgress(backup);
const result = {
  source,
  target,
  bytes: fs.statSync(target).size,
  validation: validateDatabase(backup),
  learned: cards.filter((card) => card.taught_at).length,
  tested: cards.filter((card) => card.first_test_at).length,
  reviews: backup.prepare("SELECT COUNT(*) AS count FROM reviews").get().count,
  progress: {
    completed: progress.completed_sessions,
    readyThrough: progress.ready_through,
  },
};
backup.close();

console.log(JSON.stringify(result, null, 2));
