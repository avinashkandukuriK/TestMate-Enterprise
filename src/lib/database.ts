import { cleanupReports } from "./reports";
import {
  get,
  head,
  put,
  BlobNotFoundError,
  BlobPreconditionFailedError,
} from "@vercel/blob";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expire, openQueue, retentionMs } from "./queue";

type Operation<T> = (db: ReturnType<typeof openQueue>) => T;

const day = 86400000;

// For a small queue, commit the SQLite snapshot only if no other invocation changed it.
async function snapshot<T>(action: Operation<T>, key: string) {
  const fileName =
    key === "main"
      ? "testmate/runs.sqlite"
      : "testmate/projects/" + key + "/runs.sqlite";
  // Read the storage version before the content. A concurrent write will invalidate our commit.
  const version = await head(fileName).catch((error) => {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  });
  const source = await get(fileName, { access: "private", useCache: false });
  if (!!source !== !!version) throw new Error("Snapshot changed during read");
  if (source && source.statusCode !== 200)
    throw new Error("Unexpected snapshot response");
  const dir = mkdtempSync(join(tmpdir(), "testmate-"));
  const file = join(dir, "queue.sqlite");
  try {
    if (source)
      writeFileSync(
        file,
        new Uint8Array(await new Response(source.stream).arrayBuffer()),
      );
    const db = openQueue(file);
    let result: T;
    let ttlDays: number;
    try {
      // Blob TTL is in whole days. Leave a one-day margin at the retention boundary.
      expire(db, Date.now(), retentionMs - day);
      result = action(db);
      if (db.prepare("SELECT total_changes() AS n").get()?.n === 0)
        return result;
      const oldest = db
        .prepare(
          "SELECT min(ts) AS oldest FROM (SELECT created_at AS ts FROM runs UNION ALL SELECT seen AS ts FROM agents)",
        )
        .get()?.oldest;
      const age = Math.max(0, Date.now() - Number(oldest ?? Date.now()) + 1000);
      ttlDays = Math.max(1, Math.floor((retentionMs - age) / day));
    } finally {
      db.close();
    }
    await put(fileName, readFileSync(file), {
      access: "private",
      addRandomSuffix: false,
      ttlDays,
      ...(version
        ? { allowOverwrite: true, ifMatch: version.etag }
        : { allowOverwrite: false }),
    });
    return result;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function withQueue<T>(
  action: Operation<T>,
  key = "main",
): Promise<T> {
  if (process.env.VERCEL) {
    if (process.env.VERCEL_ENV !== "production")
      throw new Error("Production storage required");
    for (let i = 0; ; i++) {
      try {
        return await snapshot(action, key);
      } catch (error) {
        if (!(error instanceof BlobPreconditionFailedError) || i >= 3)
          throw error;
      }
    }
  }
  await cleanupReports(key);
  const base = process.env.TESTMATE_LOCAL_DIR || ".testmate";
  const directory = key === "main" ? base : join(base, "projects", key);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = openQueue(join(directory, "runs.sqlite"));
  try {
    expire(db);
    return action(db);
  } finally {
    db.close();
  }
}
