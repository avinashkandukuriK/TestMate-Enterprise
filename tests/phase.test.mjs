import { test } from "node:test";
import assert from "node:assert/strict";
import {
  historyPage,
  openQueue,
  enqueue,
  claim,
  agents,
  ping,
  history,
  parseUpdate,
  update,
  expire,
  reportJob,
  finishReport,
  retentionMs,
} from "../src/lib/queue.ts";
test("numbers remain unique beyond 30 runs and report ownership follows the lease", (t) => {
  const db = openQueue(":memory:");
  t.after(() => db.close());
  for (let i = 0; i < 40; i++) enqueue(db, crypto.randomUUID(), {});
  assert.equal(new Set(history(db).map((r) => r.number)).size, 40);
  ping(db, "demo", "linux");
  const job = claim(db, "demo");
  const input = parseUpdate({
    ...job,
    status: "FAILED",
    tests: [],
    durationMs: 91,
    generating: true,
  });
  update(db, input);
  assert.equal(history(db).at(-1).runner, "demo");
  assert.ok(reportJob(db, job.id, job.lease));
  assert.equal(finishReport(db, job.id, crypto.randomUUID(), 1), undefined);
  assert.ok(finishReport(db, job.id, job.lease, null));
  const r = history(db).at(-1);
  assert.equal(r.report, "Unavailable");
  assert.equal(r.status, "FAILED");
  assert.equal(agents(db).length, 1);
  expire(db, Date.now() + retentionMs);
  assert.equal(agents(db).length, 0);
  assert.equal(history(db).length, 0);
});

test("cursor pages keep aggregates and omit successful test details", (t) => {
  const db = openQueue(":memory:");
  t.after(() => db.close());
  for (let i = 0; i < 103; i++) enqueue(db, crypto.randomUUID(), {});
  const job = claim(db);
  update(
    db,
    parseUpdate({
      ...job,
      status: "PASSED",
      durationMs: 21,
      tests: [
        {
          title: "Example",
          status: "PASSED",
          projectName: "api",
          durationMs: 14,
          retry: 0,
        },
      ],
    }),
  );
  const first = historyPage(db, Number.MAX_SAFE_INTEGER);
  const second = historyPage(db, first.next);
  assert.equal(first.runs.length, 100);
  assert.equal(second.runs.length, 3);
  assert.equal(second.next, null);
  assert.equal(second.runs.at(-1).counts.passed, 1);
  assert.equal(second.runs.at(-1).tests.length, 0);
  assert.equal(history(db).at(-1).tests.length, 1);
});
