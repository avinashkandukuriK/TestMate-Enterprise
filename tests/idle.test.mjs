import { test } from "node:test";
import assert from "node:assert/strict";
import { agents, claim, openQueue, ping } from "../src/lib/queue.ts";
import { attempts, source } from "../src/lib/limits.ts";
import { timing } from "../src/lib/timing.ts";

test("an idle runner only writes when its record is due or changed", (t) => {
  const db = openQueue(":memory:");
  t.after(() => db.close());
  const changes = () =>
    Number(db.prepare("SELECT total_changes() AS n").get().n);
  const poll = (version = "1", renew = 60000) => {
    const before = changes();
    ping(db, "demo", "linux", version, ["api"], renew);
    claim(db, "demo", true, ["api"]);
    return changes() - before;
  };
  assert.equal(poll(), 1);
  assert.equal(poll(), 0);
  assert.equal(poll("2"), 1);
  assert.equal(agents(db)[0].version, "2");
  db.prepare("UPDATE agents SET seen=seen-60000").run();
  assert.equal(poll("2"), 1);
  assert.ok(Date.now() - Number(agents(db)[0].seen) < 5000);
});

test("a healthy idle runner never looks offline", () => {
  for (const hosted of [true, false]) {
    const { idleWait, renew, offlineAfter } = timing(hosted);
    assert.ok(renew + idleWait < offlineAfter);
  }
});

test("forwarded addresses are used only behind a known proxy", () => {
  const headers = new Headers({
    "x-forwarded-for": "203.0.113.9, 192.0.2.4",
  });
  assert.equal(source(headers, {}), "local");
  assert.equal(source(headers, { TESTMATE_TRUST_PROXY: "1" }), "192.0.2.4");
  assert.equal(source(new Headers(), { TESTMATE_TRUST_PROXY: "1" }), "local");
  headers.set("x-vercel-forwarded-for", "198.51.100.7");
  assert.equal(source(headers, { VERCEL: "1" }), "198.51.100.7");
});

test("wrong passwords from one place do not lock the member out elsewhere", () => {
  const counts = new Map();
  const allowed = (from, group = "login") => {
    const next = attempts(group, "a@example.com", from).map(([key, max]) => [
      key,
      (counts.get(key) ?? 0) + 1,
      max,
    ]);
    if (next.some(([, count, max]) => count > max)) return false;
    for (const [key, count] of next) counts.set(key, count);
    return true;
  };
  for (let i = 0; i < 10; i++) assert.ok(allowed("attacker"));
  assert.equal(allowed("attacker"), false);
  assert.ok(allowed("member"));
  for (let i = 0; i < 89; i++) assert.ok(allowed("source-" + i));
  assert.equal(allowed("one-more"), false);
  for (let i = 0; i < 4; i++) assert.ok(allowed("place-" + i, "forgot"));
  assert.equal(allowed("place-5", "forgot"), false);
});
