import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const controllerSource = path.join(here, "NihongoCoachController.ps1");
const installedConfig = path.join(process.env.LOCALAPPDATA, "NihongoCoachController", "config.json");

test("status reconciles a stale shutdown schedule after reboot", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nihongo-controller-"));
  try {
    const controller = path.join(root, "NihongoCoachController.ps1");
    await fs.copyFile(controllerSource, controller);
    await fs.copyFile(installedConfig, path.join(root, "config.json"));
    await fs.writeFile(path.join(root, "state.json"), `${JSON.stringify({
      Mode: "shutdown_scheduled",
      GuardPid: 999999,
      PreparedAt: "2026-07-24T18:00:00+09:00",
      LockScheduledAt: null,
      DisplayOffScheduledAt: null,
      ShutdownScheduledAt: "2026-07-24T18:05:00+09:00",
      LastTicketPath: null,
      LastError: null,
      UpdatedAt: "2026-07-24T18:00:00+09:00",
    }, null, 2)}\n`, "utf8");
    const output = execFileSync("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", controller, "status",
    ], { encoding: "utf8" });
    const status = JSON.parse(output.replace(/^\uFEFF/, ""));
    assert.equal(status.version, "1.1.0");
    assert.equal(status.mode, "idle");
    assert.equal(status.guard_pid, null);
    assert.equal(status.state_reconciled, true);
    assert.equal(status.shutdown_scheduled_at, null);
  } finally {
    const resolved = path.resolve(root);
    assert(resolved.startsWith(path.resolve(os.tmpdir())));
    await fs.rm(resolved, { recursive: true, force: true });
  }
});
