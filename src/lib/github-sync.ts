import type { DatabaseSync } from "node:sqlite";
import type { Case } from "./policy";
import type { ExecutionRequest } from "./execution-contract";
import { GithubError, ResultsError, type GithubClient } from "./github.ts";
import { parseUpdate } from "./queue.ts";

const maxActive = 3;
const minute = 60000;
const away =
  "TestMate lost contact with GitHub for part of this run. GitHub kept testing.";

type Row = {
  id: string;
  request: string;
  targets: string | null;
  status: string;
  stage: string | null;
  note: string | null;
  lease: string;
  remote: number | null;
  sent: number;
  created_at: number;
  updated_at: number;
};
export type SyncContext = {
  client: GithubClient;
  queue: <T>(action: (db: DatabaseSync) => T) => Promise<T>;
  saveReport: (id: string, created: number, html: string) => Promise<number>;
  saveInventory: (cases: Case[]) => Promise<void>;
  now?: () => number;
};

const columns =
  "id,request,targets,status,stage,note,lease,remote,sent,created_at,updated_at";
const onGithub = "json_extract(request,'$.place')='github'";

// Takes the next waiting run. Saving `sent` first means that a crash or a lost
// answer leads to a lookup on GitHub and never to a second start.
function take(db: DatabaseSync, now: number) {
  return db
    .prepare(
      `UPDATE runs SET lease=?, sent=?, stage='SENT', updated_at=?
      WHERE id=(SELECT id FROM runs WHERE status='QUEUED' AND lease IS NULL AND ${onGithub}
        ORDER BY created_at, rowid LIMIT 1)
      AND (SELECT count(*) FROM runs WHERE status IN ('QUEUED','RUNNING')
        AND lease IS NOT NULL AND ${onGithub}) < ?
      RETURNING ${columns}`,
    )
    .get(crypto.randomUUID(), now, now, maxActive) as Row | undefined;
}

function change(db: DatabaseSync, row: Row, values: Record<string, unknown>) {
  const names = Object.keys(values);
  return db
    .prepare(
      `UPDATE runs SET ${names.map((name) => name + "=?").join(",")}
      WHERE id=? AND lease=? AND status IN ('QUEUED','RUNNING') RETURNING id`,
    )
    .get(...(Object.values(values) as string[]), row.id, row.lease);
}

function inputs(row: Row) {
  const request: ExecutionRequest = JSON.parse(row.request);
  const targets = row.targets ? JSON.parse(row.targets) : {};
  return {
    run_id: row.id,
    environment: request.environment,
    project: request.project,
    grep: request.grep,
    workers: String(request.workers),
    target_url: targets.url || "",
    target_api: targets.api || "",
  };
}

export async function syncGithub(context: SyncContext) {
  const { client, queue } = context;
  const now = context.now ?? Date.now;
  const save = (row: Row, values: Record<string, unknown>) =>
    queue((db) => change(db, row, { updated_at: now(), ...values }));
  const stop = (row: Row, status: string, note: string) =>
    save(row, { status, note, lease: null, stage: null });

  // Ignores the status, because a run cancelled meanwhile still needs its number.
  const remember = (row: Row, remote: number) =>
    queue((db) =>
      db
        .prepare("UPDATE runs SET remote=? WHERE id=? AND lease=?")
        .run(remote, row.id, row.lease),
    );

  async function start(row: Row) {
    try {
      const remote = await client.dispatch(inputs(row));
      if (remote) await remember(row, remote);
    } catch (error) {
      if (error instanceof GithubError && error.refused)
        await stop(
          row,
          "NOT_STARTED",
          error.message + " No tests were started.",
        );
      // Otherwise GitHub may have started it. The next pass looks it up.
    }
  }

  async function locate(row: Row) {
    const remote = await client.find(row.id, row.sent);
    if (remote) {
      await remember(row, remote);
      return remote;
    }
    // GitHub lists a new run within seconds. Allow a margin before giving up.
    if (now() - row.sent > 2 * minute)
      await stop(
        row,
        "NOT_STARTED",
        "GitHub did not confirm the run, and TestMate found no trace of it there.",
      );
    return null;
  }

  async function collect(row: Row, remote: number, conclusion: string | null) {
    const unreadable = () =>
      stop(
        row,
        "INTERRUPTED",
        "The results from GitHub could not be read. Check that both repositories are up to date.",
      );
    let saved;
    try {
      saved = await client.results(remote, row.id);
    } catch (error) {
      if (!(error instanceof ResultsError)) throw error;
      await unreadable();
      return;
    }
    const data = saved?.files.get("result.json");
    if (!saved || !data) {
      await stop(
        row,
        "INTERRUPTED",
        conclusion === "cancelled"
          ? "The run was cancelled on GitHub."
          : conclusion === "timed_out"
            ? "The run reached the 30 minute limit on GitHub."
            : "GitHub stopped before the tests finished. Open the run on GitHub to see why.",
      );
      return;
    }
    let result;
    let input;
    try {
      result = JSON.parse(data.toString("utf8"));
      if (result.version !== 1 || result.id !== row.id) throw new Error();
      input = parseUpdate({ ...result, lease: row.lease });
      if (input.status === "RUNNING") throw new Error();
    } catch {
      await unreadable();
      return;
    }
    const report = saved.files.get("report.html.gz");
    const expires = report
      ? await context
          .saveReport(row.id, row.created_at, report.toString("base64"))
          .catch(() => null)
      : null;
    const finished = await save(row, {
      status: input.status,
      tests: JSON.stringify(input.report),
      duration_ms: input.durationMs,
      report: expires ? "Available" : "Unavailable",
      expires,
      stage: null,
      lease: null,
    });
    if (!finished) return;
    await client.removeResults(saved.artifact).catch(() => {});
    if (Array.isArray(result.inventory) && result.inventory.length)
      await context.saveInventory(result.inventory).catch(() => {});
  }

  async function follow(row: Row) {
    const remote = row.remote ?? (await locate(row));
    if (!remote) return;
    let run;
    try {
      run = await client.run(remote);
    } catch (error) {
      if (error instanceof GithubError && error.status === 404) {
        await stop(row, "INTERRUPTED", "The run was deleted on GitHub.");
        return;
      }
      throw error;
    }
    const lost = now() - row.updated_at > 5 * minute || row.note === away;
    const progress = (values: Record<string, unknown>) =>
      save(row, { ...values, note: lost ? away : null });
    if (run.status === "completed") {
      const current = await progress({
        status: "RUNNING",
        stage: "COLLECTING",
      });
      if (current) await collect(row, remote, run.conclusion);
    } else if (run.status === "in_progress") {
      const stage =
        row.stage === "TESTS" || (await client.testing(remote))
          ? "TESTS"
          : "PREPARING";
      await progress({
        status: "RUNNING",
        stage,
        ...(row.status === "QUEUED" ? { started: now() } : {}),
      });
    } else await progress({});
  }

  async function cancel(row: Row) {
    const remote = row.remote ?? (await client.find(row.id, row.sent));
    if (remote) await client.cancel(remote);
    else if (now() - row.sent <= 2 * minute) return;
    await queue((db) =>
      db
        .prepare("UPDATE runs SET lease=NULL,remote=? WHERE id=? AND lease=?")
        .run(remote, row.id, row.lease),
    );
  }

  // One run's failure must not hold up the others. The next pass retries it.
  const attempt = async (work: Promise<void>, row: Row) => {
    try {
      await work;
    } catch (error) {
      if (error instanceof GithubError && [401, 403].includes(error.status))
        await queue((db) =>
          db
            .prepare("UPDATE runs SET note=? WHERE id=? AND lease=?")
            .run(error.message, row.id, row.lease),
        );
      console.error(
        "GitHub run check failed",
        row.id,
        error instanceof GithubError ? error.message : (error as Error).name,
      );
    }
  };

  const open = (await queue((db) =>
    db
      .prepare(
        `SELECT ${columns} FROM runs WHERE lease IS NOT NULL AND ${onGithub}
        AND status IN ('QUEUED','RUNNING','CANCELLED') ORDER BY created_at`,
      )
      .all(),
  )) as Row[];
  for (const row of open)
    await attempt(row.status === "CANCELLED" ? cancel(row) : follow(row), row);
  for (;;) {
    const row = await queue((db) => take(db, now()));
    if (!row) break;
    await start(row);
  }
}
