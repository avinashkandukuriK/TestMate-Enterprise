import { DatabaseSync } from "node:sqlite";
import type { ExecutionRequest } from "./execution-contract";

export const retentionMs = 10 * 24 * 60 * 60 * 1000;

// Runs without a place are local.
const onGithub = "COALESCE(json_extract(request,'$.place'),'')='github'";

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
  // Assign retained jobs a stable number once, including pre-upgrade rows.
  db.exec("BEGIN IMMEDIATE");
  try {
    const columns = db.prepare("PRAGMA table_info(runs)").all();
    for (const field of [
      "number INTEGER",
      "targets TEXT",
      "started INTEGER",
      "runner TEXT",
      "report TEXT",
      "expires INTEGER",
      // Used only by runs on GitHub: its run number, when TestMate sent the run,
      // the current step, and why a run stopped.
      "remote INTEGER",
      "sent INTEGER",
      "stage TEXT",
      "note TEXT",
    ]) {
      if (!columns.some((c) => c.name === field.split(" ")[0]))
        db.exec("ALTER TABLE runs ADD COLUMN " + field);
    }
    db.exec(`CREATE TABLE IF NOT EXISTS agents(name TEXT PRIMARY KEY, os TEXT, seen INTEGER);
    CREATE UNIQUE INDEX IF NOT EXISTS run_number ON runs(number);
    CREATE TRIGGER IF NOT EXISTS number_job AFTER INSERT ON runs BEGIN
      UPDATE runs SET number=max(COALESCE((SELECT max(number) FROM runs),1000)+1,
          NEW.created_at) WHERE id=NEW.id;
    END;`);
    const agentFields = db.prepare("PRAGMA table_info(agents)").all();
    for (const field of ["version", "projects"])
      if (!agentFields.some((c) => c.name === field))
        db.exec("ALTER TABLE agents ADD COLUMN " + field + " TEXT");
    const legacy = db
      .prepare(
        "SELECT id,created_at FROM runs WHERE number IS NULL ORDER BY created_at,rowid",
      )
      .all();
    for (const row of legacy)
      db.prepare(
        "UPDATE runs SET number=max(COALESCE((SELECT max(number) FROM runs),1000)+1,created_at) WHERE id=?",
      ).run(row.id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    db.close();
    throw e;
  }
  return db;
}

export function expire(
  db: DatabaseSync,
  now = Date.now(),
  retention = retentionMs,
) {
  db.prepare("DELETE FROM runs WHERE created_at <= ?").run(now - retention);
  db.prepare("DELETE FROM agents WHERE seen<=?").run(now - retention);
  db.prepare(
    "UPDATE runs SET report='Unavailable' WHERE report='Generating' AND updated_at<=?",
  ).run(now - 300000);
  // Do not automatically replay tests with possible side effects.
  db.prepare(
    `UPDATE runs SET status='INTERRUPTED', lease=NULL, updated_at=?
    WHERE (status='RUNNING' AND updated_at <= ? AND NOT ${onGithub})
       OR (status='QUEUED' AND created_at <= ? AND (lease IS NULL OR NOT ${onGithub}))`,
  ).run(now, now - 120000, now - 3600000);
  // GitHub keeps testing while the portal is off, and keeps results for 3 days.
  db.prepare(
    `UPDATE runs SET lease=NULL, updated_at=?, stage=NULL,
      status=CASE status WHEN 'CANCELLED' THEN status ELSE 'INTERRUPTED' END,
      note=CASE status WHEN 'CANCELLED' THEN note
        ELSE 'TestMate could not collect the results within three days.' END
    WHERE ${onGithub} AND lease IS NOT NULL AND sent <= ?`,
  ).run(now, now - 3 * 86400000);
}

export function enqueue(
  db: DatabaseSync,
  id: string,
  request: ExecutionRequest,
  targets: string | null = null,
) {
  const now = Date.now();
  return db
    .prepare(
      `INSERT INTO runs(id, request, created_at, updated_at,targets)
    VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id, status`,
    )
    .get(id, JSON.stringify(request), now, now, targets);
}

export function claim(
  db: DatabaseSync,
  name: string | null = null,
  targets = false,
  projects: string[] = [],
) {
  const job = db
    .prepare(
      `UPDATE runs SET status='RUNNING', lease=?, updated_at=?, started=?, runner=?
    WHERE id = (SELECT id FROM runs WHERE status='QUEUED' AND NOT ${onGithub} AND (targets IS NULL OR ?=1)
 AND (?='[]' OR json_extract(request,'$.project') IN (SELECT value FROM json_each(?)) OR
 (json_extract(request,'$.project')='all' AND ?=1))
 ORDER BY created_at, rowid LIMIT 1)
    RETURNING id, request, lease,targets`,
    )
    .get(
      crypto.randomUUID(),
      Date.now(),
      Date.now(),
      name,
      Number(targets),
      JSON.stringify(projects),
      JSON.stringify(projects),
      Number(
        ["api", "chromium", "firefox", "webkit", "mobile-chrome"].every((p) =>
          projects.includes(p),
        ),
      ),
    );
  return job
    ? {
        ...job,
        targets: job.targets ? JSON.parse(String(job.targets)) : null,
        request: JSON.parse(String(job.request)),
      }
    : null;
}

// A local runner stops its tests when its next update is refused. A run on
// GitHub keeps its lease until GitHub has been told to stop.
export function cancel(db: DatabaseSync, id: string) {
  return db
    .prepare(
      `UPDATE runs SET status='CANCELLED', stage=NULL, updated_at=?,
        lease=CASE WHEN ${onGithub} THEN lease END
      WHERE id=? AND status IN ('QUEUED','RUNNING') RETURNING id, status`,
    )
    .get(Date.now(), id);
}

export function history(
  db: DatabaseSync,
  before = Number.MAX_SAFE_INTEGER,
  limit = -1,
) {
  return db
    .prepare(
      `SELECT number,runner,started,report,expires,id,request,status,created_at,updated_at,duration_ms,tests,remote,stage,note
    FROM runs WHERE number < ? ORDER BY number DESC LIMIT ?`,
    )
    .all(before, limit)
    .map((row) => ({
      ...row,
      number: Number(row.number),
      request: JSON.parse(String(row.request)),
      tests: JSON.parse(String(row.tests)),
    }));
}

export function validId(id: unknown): id is string {
  return (
    typeof id === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)
  );
}

export function parseUpdate(body: Record<string, unknown>) {
  const { id, lease, durationMs, tests, status } = body;
  if (
    !validId(id) ||
    !validId(lease) ||
    typeof durationMs !== "number" ||
    !Number.isSafeInteger(durationMs) ||
    durationMs < 0 ||
    typeof status !== "string" ||
    !["RUNNING", "PASSED", "FAILED"].includes(status) ||
    !Array.isArray(tests) ||
    tests.length > 2000 ||
    Buffer.byteLength(JSON.stringify(tests)) > 3000000
  )
    throw new Error("Invalid update");

  const report = tests.map(
    ({
      title,
      projectName,
      status,
      durationMs,
      retry,
      testId,
      failureCategory,
      flaky,
    }) => {
      if (
        typeof title !== "string" ||
        title.length > 500 ||
        typeof projectName !== "string" ||
        projectName.length > 60 ||
        !["PASSED", "FAILED", "SKIPPED", "TIMEDOUT", "INTERRUPTED"].includes(
          status,
        ) ||
        !Number.isSafeInteger(durationMs) ||
        durationMs < 0 ||
        !Number.isSafeInteger(retry) ||
        retry < 0
      ) {
        throw new Error("Invalid test result");
      }
      return {
        title,
        projectName,
        status,
        durationMs,
        retry,
        testId: typeof testId === "string" ? testId.slice(0, 150) : undefined,
        failureCategory:
          typeof failureCategory === "string" &&
          /^[A-Z_]{1,40}$/.test(failureCategory)
            ? failureCategory
            : undefined,
        flaky: typeof flaky === "boolean" ? flaky : undefined,
      };
    },
  );
  if (status === "PASSED" && !report.length) throw new Error("Missing results");
  return {
    id,
    lease,
    durationMs,
    status,
    report,
    generating: body.generating === true,
  };
}

export function update(
  db: DatabaseSync,
  input: ReturnType<typeof parseUpdate>,
) {
  const { id, lease, durationMs, status, report } = input;
  const now = Date.now();
  return db
    .prepare(
      `UPDATE runs SET status=?, report=?, tests=?, duration_ms=?, updated_at=?
    WHERE id=? AND lease=? AND status='RUNNING' AND updated_at > ?
    RETURNING id, status`,
    )
    .get(
      status,
      status === "RUNNING"
        ? null
        : input.generating
          ? "Generating"
          : "Unavailable",
      JSON.stringify(report),
      durationMs,
      now,
      id,
      lease,
      now - 120000,
    );
}

export function ping(
  db: DatabaseSync,
  name: string,
  os: string,
  version = "",
  projects: string[] = [],
  renew = 0,
) {
  // Skip the write while the record is recent and unchanged. An unchanged
  // database is not uploaded again in hosted mode.
  db.prepare(
    `INSERT INTO agents(name,os,seen,version,projects) VALUES(?,?,?,?,?)
    ON CONFLICT(name) DO UPDATE SET
      seen=excluded.seen,os=excluded.os,version=excluded.version,projects=excluded.projects
    WHERE agents.seen <= excluded.seen - ? OR agents.os IS NOT excluded.os
      OR agents.version IS NOT excluded.version OR agents.projects IS NOT excluded.projects`,
  ).run(name, os, Date.now(), version, JSON.stringify(projects), renew);
}
export function agents(db: DatabaseSync) {
  return db
    .prepare("SELECT * FROM agents ORDER BY seen DESC")
    .all()
    .map((a) => ({ ...a, projects: JSON.parse(String(a.projects || "[]")) }));
}
export function reportJob(db: DatabaseSync, id: string, lease: string) {
  return db
    .prepare(
      "SELECT created_at FROM runs WHERE id=? AND lease=? AND report='Generating' AND status IN ('PASSED','FAILED')",
    )
    .get(id, lease);
}
export function finishReport(
  db: DatabaseSync,
  id: string,
  lease: string,
  expires: number | null,
) {
  return db
    .prepare(
      "UPDATE runs SET report=?,expires=?,lease=NULL WHERE id=? AND lease=? AND report='Generating' RETURNING id",
    )
    .get(expires ? "Available" : "Unavailable", expires, id, lease);
}

export function historyPage(db: DatabaseSync, before: number) {
  const rows = history(db, before, 101);
  let size = 0;
  const runs = [];
  for (const row of rows) {
    const tests = row.tests as { status: string }[];
    const summary = {
      ...row,
      tests: tests.filter((t) => !["PASSED", "SKIPPED"].includes(t.status)),
      counts: {
        total: tests.length,
        passed: tests.filter((t) => t.status === "PASSED").length,
        skipped: tests.filter((t) => t.status === "SKIPPED").length,
      },
    };
    size += Buffer.byteLength(JSON.stringify(summary));
    if (runs.length && (runs.length === 100 || size > 3500000)) break;
    runs.push(summary);
  }
  return {
    runs,
    next: runs.length < rows.length ? Number(runs.at(-1)?.number) : null,
  };
}
