import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

async function waitForHealth(baseUrl, child, logs) {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (child.exitCode !== null) throw new Error(`test API exited early: ${logs.join("")}`);
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {
      // The temporary server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`test API did not become ready: ${logs.join("")}`);
}

test("practical API saves learning and a complete profile-scoped exam result", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "jp-n3-practical-api-"));
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const logs = [];
  const child = spawn(process.execPath, ["server/index.mjs"], {
    cwd: projectRoot,
    env: {
      ...process.env,
      NIHONGO_COACH_DB_PATH: path.join(root, "test.db"),
      NIHONGO_COACH_API_PORT: String(port),
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  child.stdout.on("data", (chunk) => logs.push(chunk.toString()));
  child.stderr.on("data", (chunk) => logs.push(chunk.toString()));

  try {
    await waitForHealth(baseUrl, child, logs);
    const initial = await fetch(`${baseUrl}/api/practical`).then((response) => response.json());
    assert.equal(initial.practical.summary.total, 36);
    assert.equal(initial.practical.exams.length, 6);

    const learned = await fetch(`${baseUrl}/api/practical/learn`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expressionId: "pe-001" }),
    }).then((response) => response.json());
    assert.equal(Boolean(learned.progress.learnedAt), true);

    const submitted = await fetch(`${baseUrl}/api/practical/exams`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        examId: "practical-low-01",
        answers: { q1: 0, q2: 1, q3: 0, q4: 1, q5: 0, q6: 1 },
      }),
    }).then((response) => response.json());
    assert.equal(submitted.result.score, 6);
    assert.equal(submitted.result.details.length, 6);
    assert.equal(submitted.practical.summary.learned, 1);
    assert.equal(submitted.practical.summary.tested, 6);
    assert.equal(submitted.practical.summary.attempts, 1);
  } finally {
    child.kill();
    await Promise.race([
      new Promise((resolve) => child.once("exit", resolve)),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
    fs.rmSync(root, { recursive: true, force: true });
  }
});
