import { test } from "node:test";
import assert from "node:assert/strict";
import { githubClient, githubEnabled, unzip } from "../src/lib/github.ts";
import { syncGithub } from "../src/lib/github-sync.ts";
import {
  cancel,
  claim,
  enqueue,
  expire,
  history,
  openQueue,
  parseUpdate,
  update,
} from "../src/lib/queue.ts";
import { fakeGithub, zip } from "./fake-github.mjs";

const request = {
  executionId: "demo",
  environment: "qa",
  project: "chromium",
  grep: "@smoke",
  workers: 2,
  headless: true,
  place: "github",
};
const day = 86400000;

async function setup(t) {
  const db = openQueue(":memory:");
  const github = await fakeGithub();
  t.after(() => {
    github.close();
    db.close();
  });
  t.mock.method(console, "error", () => {});
  const client = githubClient(
    "https://github.com/example/tests",
    "main",
    "sample-key",
    github.url,
  );
  const reports = [];
  const inventories = [];
  let ahead = 0;
  return {
    db,
    github,
    client,
    reports,
    inventories,
    later: (ms) => (ahead += ms),
    add(targets = null) {
      const id = crypto.randomUUID();
      enqueue(db, id, request, targets);
      return id;
    },
    get: (id) => history(db).find((r) => r.id === id),
    pass: () =>
      syncGithub({
        client,
        queue: async (action) => action(db),
        saveReport: async (id, created, html) => {
          reports.push({ id, html });
          return Date.now() + day;
        },
        saveInventory: async (cases) => void inventories.push(cases),
        now: () => Date.now() + ahead,
      }),
  };
}

test("a run moves through its stages and its results are collected once", async (t) => {
  const s = await setup(t);
  const id = s.add(JSON.stringify({ url: "https://qa.example.com/", api: "" }));
  assert.equal(claim(s.db, "local-agent", true), null);
  await s.pass();
  assert.deepEqual(s.github.dispatched, [
    {
      run_id: id,
      environment: "qa",
      project: "chromium",
      grep: "@smoke",
      workers: "2",
      target_url: "https://qa.example.com/",
      target_api: "",
      ref: "main",
    },
  ]);
  assert.deepEqual([s.get(id).status, s.get(id).stage], ["QUEUED", "SENT"]);
  s.github.move(id, "in_progress");
  await s.pass();
  assert.deepEqual(
    [s.get(id).status, s.get(id).stage],
    ["RUNNING", "PREPARING"],
  );
  assert.ok(s.get(id).started);
  s.github.move(id, "in_progress", null, "in_progress");
  await s.pass();
  assert.equal(s.get(id).stage, "TESTS");
  const cases = [{ name: "Sign in", tags: ["@smoke"], projects: ["chromium"] }];
  s.github.finish(id, "PASSED", { inventory: cases });
  await s.pass();
  await s.pass();
  const run = s.get(id);
  assert.deepEqual(
    [run.status, run.report, run.duration_ms, run.tests.length, run.note],
    ["PASSED", "Available", 4100, 1, null],
  );
  assert.equal(s.reports.length, 1);
  assert.deepEqual(s.inventories, [cases]);
  assert.equal(s.github.runs[0].results, undefined);
  assert.equal(s.github.dispatched.length, 1);
});

test("a failing test gives a failed run with its report", async (t) => {
  const s = await setup(t);
  const id = s.add();
  await s.pass();
  s.github.finish(id, "FAILED");
  await s.pass();
  assert.deepEqual(
    [s.get(id).status, s.get(id).report],
    ["FAILED", "Available"],
  );
});

test("a lost answer is looked up and never sent twice", async (t) => {
  const s = await setup(t);
  s.github.mode = "lost";
  const id = s.add();
  await s.pass();
  assert.equal(s.get(id).remote, null);
  s.github.mode = "down";
  s.later(20 * 60000);
  await s.pass();
  assert.equal(s.get(id).status, "QUEUED");
  s.github.mode = "ok";
  await s.pass();
  assert.equal(s.get(id).remote, 9001);
  assert.equal(s.github.dispatched.length, 1);
});

test("a run that GitHub never received could not start", async (t) => {
  const s = await setup(t);
  s.github.mode = "down";
  const id = s.add();
  await s.pass();
  s.github.mode = "ok";
  await s.pass();
  assert.equal(s.get(id).status, "QUEUED");
  s.later(3 * 60000);
  await s.pass();
  assert.equal(s.get(id).status, "NOT_STARTED");
  await s.pass();
  assert.equal(s.github.dispatched.length, 0);
});

test("a refused key stops the run with a reason and leaves it off the local runner", async (t) => {
  const s = await setup(t);
  s.github.mode = "refused";
  const id = s.add();
  await s.pass();
  assert.equal(s.get(id).status, "NOT_STARTED");
  assert.match(s.get(id).note, /key.*No tests were started/);
  assert.equal(claim(s.db, "local-agent", true), null);
});

test("cancelling reaches GitHub, also while the answer is missing", async (t) => {
  const s = await setup(t);
  const first = s.add();
  await s.pass();
  assert.equal(cancel(s.db, first).status, "CANCELLED");
  await s.pass();
  assert.equal(s.github.runs[0].conclusion, "cancelled");
  s.github.mode = "lost";
  const second = s.add();
  await s.pass();
  cancel(s.db, second);
  s.github.mode = "ok";
  await s.pass();
  assert.equal(s.github.runs[1].conclusion, "cancelled");
  assert.equal(s.get(second).status, "CANCELLED");
  const third = s.add();
  cancel(s.db, third);
  await s.pass();
  assert.equal(s.github.dispatched.length, 2);
  assert.equal(cancel(s.db, third), undefined);
});

test("cancelling a local run makes its runner's next update fail", async (t) => {
  const { db } = await setup(t);
  const id = crypto.randomUUID();
  enqueue(db, id, { grep: "@smoke" });
  const job = claim(db, "local-agent");
  cancel(db, id);
  const input = { ...job, status: "PASSED", tests: [{}], durationMs: 1 };
  input.tests = [
    {
      title: "a",
      projectName: "api",
      status: "PASSED",
      durationMs: 1,
      retry: 0,
    },
  ];
  assert.equal(update(db, parseUpdate(input)), undefined);
  assert.equal(history(db)[0].status, "CANCELLED");
});

test("runs continue on GitHub while the portal is off, for up to three days", async (t) => {
  const s = await setup(t);
  const id = s.add();
  const lost = s.add();
  await s.pass();
  s.github.finish(id);
  s.later(2 * day);
  expire(s.db, Date.now() + 2 * day);
  await s.pass();
  assert.equal(s.get(id).status, "PASSED");
  assert.match(s.get(id).note, /lost contact/);
  expire(s.db, Date.now() + 3 * day + 1000);
  assert.equal(s.get(lost).status, "INTERRUPTED");
  const waiting = s.add();
  expire(s.db, Date.now() + 3600001);
  assert.equal(s.get(waiting).status, "INTERRUPTED");
});

test("at most three runs are on GitHub at once", async (t) => {
  const s = await setup(t);
  const ids = Array.from({ length: 5 }, () => s.add());
  await s.pass();
  assert.equal(s.github.dispatched.length, 3);
  s.github.finish(ids[0]);
  await s.pass();
  assert.equal(s.github.dispatched.length, 4);
});

test("missing or damaged results never count as a pass", async (t) => {
  const s = await setup(t);
  const [empty, other, broken] = [s.add(), s.add(), s.add()];
  await s.pass();
  s.github.move(empty, "completed", "failure");
  s.github.finish(other, "PASSED", { id: crypto.randomUUID() });
  s.github.finish(broken);
  s.github.runs[2].results = Buffer.from("not a zip");
  await s.pass();
  for (const id of [empty, other, broken]) {
    assert.equal(s.get(id).status, "INTERRUPTED");
    assert.ok(s.get(id).note);
  }
});

test("only finished TestMate runs past the limit are deleted on GitHub", async (t) => {
  const s = await setup(t);
  for (let i = 0; i < 3; i++) s.add();
  await s.pass();
  const old = new Date(Date.now() - 11 * day).toISOString();
  Object.assign(s.github.runs[0], { status: "completed", created_at: old });
  Object.assign(s.github.runs[1], { created_at: old });
  Object.assign(s.github.runs[2], { status: "completed" });
  await s.client.clean(Date.now() - 10 * day);
  assert.deepEqual(
    s.github.runs.map((r) => r.id),
    [9002, 9003],
  );
});

test("ZIP reading and the on switch", () => {
  const data = zip({ "result.json": "{}", other: "x" });
  assert.deepEqual(
    [...unzip(data, ["result.json"])].map(([k, v]) => [k, String(v)]),
    [["result.json", "{}"]],
  );
  const env = { TESTMATE_GITHUB_TOKEN: "sample-key" };
  assert.equal(githubEnabled("main", env), true);
  assert.equal(githubEnabled("pay", env), false);
  assert.equal(githubEnabled("main", { ...env, VERCEL: "1" }), false);
  assert.equal(githubEnabled("main", {}), false);
});
