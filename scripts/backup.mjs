import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";

const name = /^workspace-\d{4}-\d\d-\d\d\.json$/;

// Keep one copy of accounts and settings per day. Test results are left out
// so that they never outlive the ten-day limit.
export function backup(data, folder, now = new Date(), keep = 10) {
  const source = join(data, "workspace.json");
  if (!existsSync(source)) return null;
  JSON.parse(readFileSync(source, "utf8"));
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const file = join(
    folder,
    "workspace-" + now.toISOString().slice(0, 10) + ".json",
  );
  copyFileSync(source, file + ".tmp");
  renameSync(file + ".tmp", file);
  const old = readdirSync(folder)
    .filter((f) => name.test(f))
    .sort()
    .slice(0, -keep);
  for (const f of old) rmSync(join(folder, f));
  return file;
}
