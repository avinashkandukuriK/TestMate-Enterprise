"use client";
import { blocked, settle } from "@/lib/policy";
import { Progress, again, isGithub, placeName } from "@/components/progress";
import { useState, use } from "react";
import Link from "@/components/project-link";
import { usePortal, type Run } from "@/components/portal-shell";
import { Connection, CopyText } from "@/components/ui";
import { ReportButtons } from "@/components/report-buttons";
import {
  Badge,
  Select,
  Pages,
  Refresh,
  stats,
  csv,
  duration,
  numberOf,
  statusOf,
  complete,
  download,
} from "@/components/metrics";
import { projects } from "@/lib/portal-data";
function Results({ run, initial }: { run: Run; initial: string }) {
  const [query, search] = useState(""),
    [status, set] = useState(initial),
    [order, sort] = useState("Failures first");
  const rows = run.tests.filter(
    (t) =>
      (status === "All" || statusOf(t) === status.toUpperCase()) &&
      t.title.toLowerCase().includes(query.toLowerCase().trim()),
  );
  const rank = ["FAILED", "SKIPPED", "PASSED"];
  rows.sort((a, b) =>
    order === "Failures first"
      ? rank.indexOf(statusOf(a)) - rank.indexOf(statusOf(b))
      : order === "Slowest first"
        ? b.durationMs - a.durationMs
        : order === "Test name"
          ? a.title.localeCompare(b.title)
          : 0,
  );
  return (
    <>
      <div className="tools controls">
        <input
          type="search"
          aria-label="Search tests"
          placeholder="Search test names"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <Select
          label="Test status"
          options={["All", "Passed", "Failed", "Skipped"].map((v) => [
            v,
            v +
              " (" +
              run.tests.filter(
                (t) => v === "All" || statusOf(t) === v.toUpperCase(),
              ).length +
              ")",
          ])}
          value={status}
          change={set}
        />
        <Select
          label="Sort tests"
          options={[
            "Failures first",
            "Slowest first",
            "Test name",
            "Original order",
          ].map((v) => [v, v])}
          value={order}
          change={sort}
        />
        <button
          className="secondary"
          onClick={() => {
            search("");
            set("All");
            sort("Failures first");
          }}
        >
          Reset
        </button>
      </div>
      <Pages items={rows} noun="tests" initial={5} key={query + status + order}>
        {(list) => (
          <>
            <div className="testrow labels">
              <span>Test name</span>
              <span>Status</span>
              <span>Duration</span>
            </div>
            {list.map((t, i) => (
              <details key={(t.testId || t.title) + i} className="caseDetails">
                <summary className="testrow">
                  <b>{t.title}</b>
                  <span>
                    <Badge status={t.status} />
                  </span>
                  <span>
                    {t.status === "SKIPPED" ? "—" : duration(t.durationMs)}
                  </span>
                </summary>
                <div className="caseInfo">
                  {t.projectName} · {t.retry} retries {t.flaky && " · Flaky"}
                  {t.testId && <small>Test ID · {t.testId}</small>}
                  {statusOf(t) === "FAILED" && (
                    <p className="err">
                      {t.failureCategory?.replaceAll("_", " ") || t.status} ·
                      Check the Allure report for detailed evidence.
                    </p>
                  )}
                </div>
              </details>
            ))}
          </>
        )}
      </Pages>
    </>
  );
}
const tabs = [
  "Overview",
  "Test results",
  "Failures",
  "Reports",
  "Configuration",
];
function Detail({ run: r }: { run: Run }) {
  const {
    date,
    launch,
    role,
    config,
    project,
    enqueue,
    cancel,
    sending,
    notice,
  } = usePortal();
  const [problem, warn] = useState("");
  const [stopping, stop] = useState(false);
  const runs = config.rights?.includes("run"),
    reason = blocked(config, settle(config, again(r)), role),
    active = ["QUEUED", "RUNNING"].includes(r.status);
  const [tab, select] = useState(0),
    [filter, setFilter] = useState("All");
  const a = stats([r]),
    n = numberOf(r),
    v = r.request;
  function open(i: number, f = "All") {
    select(i);
    setFilter(f);
  }
  return (
    <>
      <Link href="/executions" className="jump">
        ← Executions
      </Link>
      <div className="row detailHead">
        <div>
          <small>{n}</small>
          <h1>{v.executionId}</h1>
          <Badge status={r.status} /> · {placeName(r)} ·{" "}
          {v.environment.toUpperCase()} · {projects[v.project]} ·{" "}
          {r.duration_ms ? duration(r.duration_ms) : "—"}
        </div>
        <div className="tools">
          <Refresh />
          {isGithub(r) && !!r.remote && project && (
            <a
              className="secondary"
              href={
                project.repository.replace(/\/$/, "") +
                "/actions/runs/" +
                r.remote
              }
              target="_blank"
              rel="noreferrer"
            >
              View on GitHub
            </a>
          )}
          {runs && active && (
            <button
              className="secondary"
              disabled={stopping}
              onClick={async () => {
                stop(true);
                warn("");
                try {
                  await cancel(r.id);
                } catch (e) {
                  warn((e as Error).message);
                } finally {
                  stop(false);
                }
              }}
            >
              {stopping ? "Cancelling…" : "Cancel run"}
            </button>
          )}
          {runs && !active && (
            <button
              disabled={!!reason}
              title={reason || "Review settings before submitting"}
              className="secondary"
              onClick={() => launch(again(r))}
            >
              {" "}
              Run again
            </button>
          )}
          {tab !== 3 && <ReportButtons run={r} />}
        </div>
      </div>
      {(problem || notice) && (
        <p className="err" role="alert">
          {problem || notice}
        </p>
      )}
      {r.status === "NOT_STARTED" ? (
        <div className="err stack" role="alert">
          <strong>GitHub did not start this run</strong>
          <span>{r.note}</span>
          {runs && (
            <div className="tools">
              <button
                className="primary"
                disabled={
                  sending || !!blocked(config, { ...v, place: "local" }, role)
                }
                onClick={() => void enqueue({ ...v, place: "local" })}
              >
                Run locally
              </button>
            </div>
          )}
        </div>
      ) : (
        r.note && <p className="note">{r.note}</p>
      )}
      <Progress run={r} />
      {complete(r) && (
        <div className="metrics">
          {(
            [
              ["Total", a.total],
              ["Passed", a.passed],
              ["Failed", a.failed],
              ["Skipped", a.skipped],
              ["Pass rate", a.rate],
            ] as const
          ).map(([label, value], i) => (
            <button
              className="panel"
              key={label}
              onClick={() => open(1, i > 0 && i < 4 ? label : "All")}
            >
              {label}
              <strong>{value}</strong>
            </button>
          ))}
        </div>
      )}
      <div className="tabs">
        {tabs.map((t, i) => (
          <button key={t} aria-pressed={tab === i} onClick={() => open(i)}>
            {t}
          </button>
        ))}
      </div>
      <section className="panel pad" key={tab + filter}>
        {tab === 0 && (
          <div className="stack">
            <h2>Execution overview</h2>
            <p>
              Submitted · {date(r.created_at)}
              <br />
              Started · {r.started ? date(r.started) : "—"}
              <br />
              {complete(r) ? "Completed" : "Updated"} · {date(r.updated_at)}
              <br />
              Runs on · {placeName(r)}
              {!isGithub(r) && (
                <>
                  <br />
                  Runner · {r.runner || "—"}
                </>
              )}
              <br />
              Flaky tests ·{" "}
              {a.tests.length && a.tests.every((t) => t.flaky !== undefined)
                ? a.tests.filter((t) => t.flaky).length
                : "—"}
            </p>
            {r.status === "QUEUED" && !isGithub(r) && (
              <Link className="jump" href="/runners">
                Waiting for an available runner →
              </Link>
            )}
            {r.status === "INTERRUPTED" && !r.note && (
              <p>Queue or runner timeout. Check the runner before retrying.</p>
            )}
            {r.status === "FAILED" && !a.failed && (
              <p>
                The runner failed without reporting a failed test. Check{" "}
                {isGithub(r) ? "the run on GitHub" : "runner logs"}.
              </p>
            )}
            {a.failed > 0 && (
              <button className="link" onClick={() => open(2)}>
                Investigate failures →
              </button>
            )}
            <strong>Run ID</strong>
            <CopyText text={r.id} label="Copy Run ID" />
            <CopyText text={n} label="Copy execution number" />
          </div>
        )}
        {tab === 1 && <Results run={r} initial={filter} />}
        {tab === 2 && (
          <>
            {!a.failed ? (
              <p>No completed test failures reported.</p>
            ) : (
              <Results
                run={{
                  ...r,
                  tests: r.tests.filter((t) => statusOf(t) === "FAILED"),
                }}
                initial="Failed"
              />
            )}
          </>
        )}
        {tab === 3 && (
          <div className="stack">
            <h2>Allure report</h2>
            <ReportButtons run={r} />
            {r.expires && <p>Available until {date(r.expires)}</p>}
            {r.report === "Unavailable" && (
              <p>
                {isGithub(r)
                  ? "GitHub sent no usable report for this run."
                  : "Check the local Allure results, runner version and upload size."}
              </p>
            )}
            <div className="tools">
              <button
                className="secondary"
                onClick={() =>
                  download(
                    n + ".json",
                    new Blob([JSON.stringify(r, null, 2)], {
                      type: "application/json",
                    }),
                  )
                }
              >
                Download JSON
              </button>
              <button
                className="secondary"
                disabled={!r.tests.length}
                onClick={() =>
                  csv(n, [
                    [
                      "Test",
                      "Browser / API",
                      "Status",
                      "Duration ms",
                      "Retries",
                    ],
                    ...r.tests.map((t) => [
                      t.title,
                      t.projectName,
                      t.status,
                      t.durationMs,
                      t.retry,
                    ]),
                  ])
                }
              >
                Download CSV
              </button>
            </div>
            {!isGithub(r) && (
              <>
                <strong>Runner folder</strong>
                <CopyText text={"artifacts/runs/" + r.id + "/"} />
                <CopyText
                  text={
                    "npx playwright show-report artifacts/runs/" +
                    r.id +
                    "/playwright-report"
                  }
                />
              </>
            )}
          </div>
        )}
        {tab === 4 && (
          <div className="stack">
            <h2>Configuration</h2>
            <p>
              Suite · {v.grep}
              <br />
              Environment · {v.environment}
              <br />
              Browser / API · {projects[v.project]}
              <br />
              Workers · {v.workers}
              <br />
              Headless ·{" "}
              {v.project === "api" ? "N/A" : v.headless ? "Yes" : "No"}
            </p>
          </div>
        )}
      </section>
    </>
  );
}
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params),
    { runs, connected, loading } = usePortal();
  const run = runs.find((r) => r.id === id || numberOf(r) === id.toUpperCase());
  if (!connected)
    return <Connection description="Connect to view this execution." />;
  if (run?.counts)
    return (
      <section className="panel pad">
        <p>
          {loading ? "Loading test results…" : "Refresh to load test results."}
        </p>
        <Refresh />
      </section>
    );
  return run ? (
    <Detail key={id} run={run} />
  ) : (
    <section className="panel pad">
      <p>{loading ? "Loading…" : "Execution expired or unavailable."}</p>
      <Refresh />
    </section>
  );
}
