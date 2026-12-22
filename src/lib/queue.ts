import { DatabaseSync } from "node:sqlite";
import type { ExecutionRequest } from "./execution-contract";

export const retentionMs = 10 * 24 * 60 * 60 * 1000;

export function openQueue(file: string) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=5000;
    PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY, request TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'QUEUED',
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      lease TEXT, duration_ms INTEGER NOT NULL DEFAULT 0, tests TEXT NOT NULL DEFAULT '[]'
    );
    CREATE INDEX IF NOT EXISTS run_age ON runs(created_at);`);
  return db;
}

export function expire(db: DatabaseSync, now = Date.now(), retention = retentionMs) {
  db.prepare("DELETE FROM runs WHERE created_at <= ?").run(now - retention);
  // Do not automatically replay tests with possible side effects.
  db.prepare(`UPDATE runs SET status='INTERRUPTED', lease=NULL, updated_at=?
    WHERE (status='RUNNING' AND updated_at <= ?)
       OR (status='QUEUED' AND created_at <= ?)`).run(now, now - 120000, now - 3600000);
}

export function enqueue(db: DatabaseSync, id: string, request: ExecutionRequest) {
  const now = Date.now();
  return db.prepare(`INSERT INTO runs(id, request, created_at, updated_at)
    VALUES (?,?,?,?) ON CONFLICT DO NOTHING RETURNING id, status`)
    .get(id, JSON.stringify(request), now, now);
}

export function claim(db: DatabaseSync) {
  const job = db.prepare(`UPDATE runs SET status='RUNNING', lease=?, updated_at=?
    WHERE id = (SELECT id FROM runs WHERE status='QUEUED' ORDER BY created_at, rowid LIMIT 1)
    RETURNING id, request, lease`).get(crypto.randomUUID(), Date.now());
  return job ? { ...job, request: JSON.parse(String(job.request)) } : null;
}

export function history(db: DatabaseSync) {
  return db.prepare(`SELECT id,request,status,created_at,updated_at,duration_ms,tests
    FROM runs ORDER BY created_at DESC, rowid DESC LIMIT 30`).all().map(row => ({
      ...row, request: JSON.parse(String(row.request)), tests: JSON.parse(String(row.tests))
    }));
}

export function validId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
}

export function parseUpdate(body: Record<string, unknown>) {
  const { id, lease, durationMs, tests, status } = body;
  if (!validId(id) || !validId(lease) ||
      typeof durationMs !== "number" || !Number.isSafeInteger(durationMs) || durationMs < 0 ||
      typeof status !== "string" || !["RUNNING", "PASSED", "FAILED"].includes(status) ||
      !Array.isArray(tests) || tests.length > 200) throw new Error("Invalid update");

  const report = tests.map(({ title, projectName, status, durationMs, retry }) => {
    if (typeof title !== "string" || title.length > 500 ||
        typeof projectName !== "string" || projectName.length > 60 ||
        !["PASSED", "FAILED", "SKIPPED", "TIMEDOUT", "INTERRUPTED"].includes(status) ||
        !Number.isSafeInteger(durationMs) || durationMs < 0 || !Number.isSafeInteger(retry) || retry < 0) {
      throw new Error("Invalid test result");
    }
    return { title, projectName, status, durationMs, retry };
  });
  if (status === "PASSED" && !report.length) throw new Error("Missing results");
  return { id, lease, durationMs, status, report };
}

export function update(db: DatabaseSync, input: ReturnType<typeof parseUpdate>) {
  const { id, lease, durationMs, status, report } = input;
  const now = Date.now();
  return db.prepare(`UPDATE runs SET status=?, tests=?, duration_ms=?, updated_at=?
    WHERE id=? AND lease=? AND status='RUNNING' AND updated_at > ?
    RETURNING id, status`).get(status, JSON.stringify(report), durationMs, now, id, lease, now - 120000);
}
