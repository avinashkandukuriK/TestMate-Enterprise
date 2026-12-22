import { test } from "node:test";
import assert from "node:assert/strict";
import { openQueue, enqueue, claim, history, expire, update, parseUpdate, retentionMs } from "../src/lib/queue.ts";

test("claims once, rejects stale leases and retains only ten days", t => {
  const db = openQueue(":memory:");
  t.after(() => db.close());
  const id = crypto.randomUUID();
  const request = { grep: "@reference" };
  assert.equal(enqueue(db, id, request).status, "QUEUED");
  assert.equal(enqueue(db, id, request), undefined);
  expire(db, Date.now(), retentionMs - 86400000);
  const job = claim(db);
  assert.deepEqual(job.request, request);
  assert.equal(claim(db), null);
  const input = parseUpdate({ ...job, status: "FAILED", tests: [], durationMs: 23 });
  assert.equal(update(db, { ...input, lease: crypto.randomUUID() }), undefined);
  assert.equal(update(db, input).status, "FAILED");
  assert.equal(update(db, input), undefined);
  const [run] = history(db);
  assert.equal(run.lease, undefined);
  expire(db, run.created_at + retentionMs - 1);
  assert.equal(history(db).length, 1);
  expire(db, run.created_at + retentionMs);
  assert.equal(history(db).length, 0);
});

test("interrupted runs cannot be replayed", t => {
  const db = openQueue(":memory:");
  t.after(() => db.close());
  enqueue(db, crypto.randomUUID(), {});
  claim(db);
  expire(db, Date.now() + 121000);
  assert.equal(history(db)[0].status, "INTERRUPTED");
  assert.equal(claim(db), null);
});
