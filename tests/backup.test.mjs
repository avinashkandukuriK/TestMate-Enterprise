import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backup } from "../scripts/backup.mjs";

test("keeps ten daily copies of accounts and nothing else", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "testmate-backup-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const folder = join(dir, "backups");
  assert.equal(backup(dir, folder), null);
  writeFileSync(join(dir, "runs.sqlite"), "results");
  for (let day = 1; day <= 12; day++) {
    writeFileSync(join(dir, "workspace.json"), JSON.stringify({ day }));
    backup(dir, folder, new Date(Date.UTC(2026, 0, day)));
  }
  writeFileSync(join(dir, "workspace.json"), JSON.stringify({ day: "late" }));
  const last = backup(dir, folder, new Date(Date.UTC(2026, 0, 12, 20)));
  assert.equal(JSON.parse(readFileSync(last, "utf8")).day, "late");
  assert.equal(readdirSync(folder).length, 10);
  assert.equal(readdirSync(folder).sort()[0], "workspace-2026-01-03.json");

  writeFileSync(join(dir, "workspace.json"), "{ damaged");
  assert.throws(() => backup(dir, folder));
  assert.equal(JSON.parse(readFileSync(last, "utf8")).day, "late");
});
