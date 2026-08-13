import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "jp-n3-pages-"));
const databasePath = path.join(temporaryRoot, "nihongo-coach.db");
const outputDirectory = path.join(projectRoot, "public", "generated");
const outputPath = path.join(outputDirectory, "catalog.json.gz");

try {
  execFileSync(process.execPath, [
    path.join(projectRoot, "coach", "data", "migrate.mjs"),
    "--source-root", temporaryRoot,
    "--db", databasePath,
  ], {
    cwd: projectRoot,
    env: { ...process.env, NODE_NO_WARNINGS: "1" },
    stdio: ["ignore", "ignore", "inherit"],
  });

  process.env.NIHONGO_COACH_DB_PATH = databasePath;
  process.env.NIHONGO_COACH_PROJECT_ROOT = temporaryRoot;
  const serverModuleUrl = `${pathToFileURL(path.join(projectRoot, "server", "index.mjs")).href}?pages=${Date.now()}`;
  const { buildStaticCatalog } = await import(serverModuleUrl);
  const catalog = buildStaticCatalog();

  fs.mkdirSync(outputDirectory, { recursive: true });
  const json = JSON.stringify(catalog);
  fs.rmSync(path.join(outputDirectory, "catalog.json"), { force: true });
  fs.writeFileSync(outputPath, gzipSync(json, { level: 9 }));
  const megabytes = fs.statSync(outputPath).size / 1024 / 1024;
  console.log(`GitHub Pages catalog: ${catalog.cards.length} cards, ${megabytes.toFixed(1)} MB compressed`);
} finally {
  fs.rmSync(temporaryRoot, { recursive: true, force: true });
}
