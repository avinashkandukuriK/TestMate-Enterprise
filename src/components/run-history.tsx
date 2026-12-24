"use client";
import { blocked, settle } from "@/lib/policy";
import { useState, Suspense } from "react";
import Link from "@/components/project-link";
import { useSearchParams } from "next/navigation";
import { Layers, Activity, Clock, CircleCheck, CircleX } from "lucide-react";
import { usePortal, type Run } from "./portal-shell";
import { Connection } from "./ui";
import {
  Badge,
  Refresh,
  Pages,
  Select,
  numberOf,
  duration,
  stats,
  csv,
  complete,
  statusOf,
  statusName,
} from "./metrics";
import { tagOf } from "@/lib/policy";
import { projects, suites, profiles } from "@/lib/portal-data";
import { ReportButtons } from "./report-buttons";
import { placeName, again } from "./progress";

function RunTable({
  rows,
  compact = false,
}: {
  rows: Run[];
  compact?: boolean;
}) {
  const { date, launch, role, config } = usePortal();
  return (
    <div className="scroll historyTable">
      <table>
        <thead>
          <tr>
            {[
              "Execution",
              "Status",
              "Runs on",
              "Environment",
              "Browser / API",
              "Pass / Fail / Skip",
              "Pass rate",
              "Duration",
              ...(compact ? [] : ["Submitted", "Actions"]),
            ].map((n) => (
              <th key={n}>{n}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const a = stats([r]);
            return (
              <tr key={r.id}>
                <td>
                  <Link className="jump" href={"/executions/" + r.id}>
                    {r.request.executionId}
                  </Link>
                  <small>
                    {numberOf(r)} · {r.request.grep}
                  </small>
                </td>
                <td>
                  <Badge status={r.status} />
                </td>
                <td>{placeName(r)}</td>
                <td>{r.request.environment.toUpperCase()}</td>
                <td>{projects[r.request.project]}</td>
                <td>
                  {a.total ? [a.passed, a.failed, a.skipped].join(" / ") : "—"}
                </td>
                <td>
                  {a.rate}
                  {a.total > 0 && (
                    <div
                      className="meter"
                      style={{ background: gradient(a) }}
                    />
                  )}
                </td>
                <td>{r.duration_ms ? duration(r.duration_ms) : "—"}</td>
                {!compact && (
                  <>
                    <td>{date(r.created_at)}</td>
                    <td>
                      <div className="tools">
                        {complete(r) && <ReportButtons run={r} small />}
                        {config.rights?.includes("run") && (
                          <button
                            disabled={
                              !!blocked(config, settle(config, again(r)), role)
                            }
                            title={
                              blocked(config, settle(config, again(r)), role) ||
                              "Review settings before submitting"
                            }
                            className="link"
                            onClick={() => launch(again(r))}
                          >
                            {" "}
                            Run again
                          </button>
                        )}
                      </div>
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
function gradient(a: ReturnType<typeof stats>, circle = false) {
  const start = (100 * a.passed) / (a.total || 1),
    end = (100 * (a.passed + a.failed)) / (a.total || 1);
  return (
    (circle ? "conic-gradient(" : "linear-gradient(to right,") +
    "#109b87 " +
    start +
    "%,#e56677 " +
    start +
    "% " +
    end +
    "%,#dbe3ed " +
    end +
    "%)"
  );
}
const statuses = [
  "",
  "RUNNING",
  "QUEUED",
  "FAILED",
  "PASSED",
  "INTERRUPTED",
  "NOT_STARTED",
  "CANCELLED",
  "ACTIVE",
];
export function RunHistory({ compact = false }: { compact?: boolean }) {
  return (
    <Suspense fallback={<p>Loading executions…</p>}>
      <Workspace compact={compact} />
    </Suspense>
  );
}
function Workspace({ compact }: { compact: boolean }) {
  const params = useSearchParams();
  const { runs, connected, now, display, launch, config, root } = usePortal();
  const [order, sort] = useState(params.get("sort") || "new");
  const [query, setQuery] = useState(params.get("q") || "");
  const get = (k: string) => params.get(k) || "";
  const days = Number(get("days")) || (compact ? 7 : 10);
  const filters = new URLSearchParams(params);
  function url(
    key: string,
    value: string,
    base = compact ? "/" : "/executions",
  ) {
    const next = new URLSearchParams(filters);
    if (value) next.set(key, value);
    else next.delete(key);
    return base + "?" + next.toString();
  }
  function apply(key: string, value: string) {
    window.history.replaceState(
      null,
      "",
      root + url(key, value).replace(/^\/\?/, "/dashboard?"),
    );
  }
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: display.zone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const keys = Array.from(
    { length: days === 1 ? 1 : days === 3 ? 3 : days === 7 ? 7 : 10 },
    (_, i) => date.format(now - i * 86400000),
  ).reverse();
  const rows = runs.filter(
    (r) =>
      (days === 10 || keys.includes(date.format(r.created_at))) &&
      (!get("env") || get("env") === r.request.environment) &&
      (!get("project") || r.request.project === get("project")) &&
      (!get("suite") || tagOf(get("suite")) === tagOf(r.request.grep)) &&
      [
        r.request.grep,
        r.id,
        r.request.executionId,
        numberOf(r),
        r.request.project,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function match(r: Run, s: string) {
    return (
      !s ||
      r.status === s ||
      (s === "ACTIVE" && ["QUEUED", "RUNNING"].includes(r.status))
    );
  }
  const filtered = rows
    .filter((r) => match(r, get("status")))
    .sort((a, b) =>
      order === "duration"
        ? b.duration_ms - a.duration_ms
        : order === "name"
          ? a.request.executionId.localeCompare(b.request.executionId)
          : order === "old"
            ? a.number - b.number
            : b.number - a.number,
    );
  const a = stats(rows);
  if (!connected)
    return (
      <section className="panel">
        <Connection description="Connect to see execution results, private reports and runner availability." />
      </section>
    );
  const controls = (
    <div className="tools controls">
      {!compact && (
        <input
          aria-label="Search executions"
          type="search"
          placeholder="Search name, number or Run ID"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            apply("q", e.target.value);
          }}
        />
      )}
      <Select
        label="Period"
        options={[
          ["1", "Today"],
          ["3", "Last 3 days"],
          ["7", "Last 7 days"],
          ["10", "Last 10 days"],
        ]}
        value={String(days)}
        change={(v) => apply("days", v)}
      />
      <Select
        label="Environment"
        value={get("env")}
        change={(v) => apply("env", v)}
        options={[
          ["", "All environments"],
          ...Object.keys(profiles).map<[string, string]>((v) => [
            v,
            v.toUpperCase(),
          ]),
        ]}
      />
      <Select
        label="Browser / API"
        value={get("project")}
        change={(v) => apply("project", v)}
        options={[["", "All browsers and API"], ...Object.entries(projects)]}
      />
      <Select
        label="Suite"
        value={get("suite")}
        change={(v) => apply("suite", v)}
        options={[
          ["", "All suites"],
          ...suites
            .filter((s) => s.tag !== "@web")
            .map<[string, string]>((s) => [s.tag, s.name]),
        ]}
      />
      {!compact && (
        <Select
          label="Sort executions"
          options={[
            ["new", "Newest first"],
            ["old", "Oldest first"],
            ["duration", "Longest first"],
            ["name", "Execution name"],
          ]}
          value={order}
          change={(v) => {
            sort(v);
            apply("sort", v);
          }}
        />
      )}
      <button
        className="secondary"
        onClick={() => {
          window.history.replaceState(null, "", location.pathname);
          setQuery("");
          sort("new");
        }}
      >
        Reset
      </button>
      <Refresh />
    </div>
  );
  if (!compact)
    return (
      <>
        <div className="tabs">
          {statuses.map((s) => (
            <button
              key={s}
              aria-pressed={s === get("status")}
              onClick={() => apply("status", s)}
            >
              {statusName(s) || "All"} ·{" "}
              {rows.filter((r) => match(r, s)).length}
            </button>
          ))}
        </div>
        <section className="panel pad">
          {controls}
          <button
            className="link"
            disabled={!filtered.length}
            onClick={() =>
              csv("executions", [
                [
                  "Number",
                  "Name",
                  "Run ID",
                  "Environment",
                  "Browser / API",
                  "Suite",
                  "Status",
                  "Duration ms",
                  "Submitted UTC",
                  "Passed",
                  "Failed",
                  "Skipped",
                  "Runs on",
                ],
                ...filtered.map((r) => {
                  const m = stats([r]);
                  return [
                    numberOf(r),
                    r.request.executionId,
                    r.id,
                    r.request.environment,
                    r.request.project,
                    r.request.grep,
                    r.status,
                    r.duration_ms,
                    new Date(r.created_at).toISOString(),
                    m.passed,
                    m.failed,
                    m.skipped,
                    placeName(r),
                  ];
                }),
              ])
            }
          >
            Export CSV
          </button>
          <Pages
            items={filtered}
            noun="executions"
            key={params.toString() + query + order}
          >
            {(list) => <RunTable rows={list} />}
          </Pages>
        </section>
      </>
    );
  filters.set("days", String(days));
  const cards = [
    ["Total executions", rows.length, Layers, ""],
    ["Test pass rate", a.rate, CircleCheck, ""],
    ["Failed tests", a.failed, CircleX, "FAILED"],
    [
      "Active runs",
      rows.filter((r) => match(r, "ACTIVE")).length,
      Activity,
      "ACTIVE",
    ],
    ["Avg. duration", a.avg, Clock, ""],
  ] as const;
  const byDay = keys.map((k) =>
    stats(rows.filter((r) => date.format(r.created_at) === k)),
  );
  const max = Math.max(1, ...byDay.map((day) => day.total));
  const failures = new Map<string, number>();
  for (const t of a.tests)
    if (statusOf(t) === "FAILED") {
      const name = t.projectName + " · " + t.title;
      failures.set(name, (failures.get(name) || 0) + 1);
    }
  return (
    <>
      {controls}
      <div className="metrics">
        {cards.map(([title, value, Icon, status]) => (
          <Link
            key={title}
            className="panel"
            href={url("status", status, "/executions")}
          >
            <Icon />
            {title}
            <strong>{value}</strong>
          </Link>
        ))}
      </div>
      {!rows.length ? (
        <section className="panel empty">
          <h2>
            {runs.length
              ? "No executions match these filters"
              : "No executions yet"}
          </h2>
          {config.rights?.includes("run") && (
            <button
              className="primary"
              disabled={config.paused}
              onClick={() => launch()}
            >
              Configure a run
            </button>
          )}
        </section>
      ) : (
        <>
          <div className="charts">
            <section className="panel pad">
              <div className="row">
                <h2>Test results by day</h2>
                <small>{a.total} reported tests</small>
              </div>
              <div className="plot">
                {byDay.map((m, i) => (
                  <div
                    key={i}
                    className="column"
                    title={
                      keys[i] +
                      " · " +
                      m.passed +
                      " passed, " +
                      m.failed +
                      " failed, " +
                      m.skipped +
                      " skipped"
                    }
                    style={{
                      height: (100 * m.total) / max + "%",
                      background: gradient(m).replace("to right", "to top"),
                    }}
                  >
                    <small>{keys[i].slice(-5)}</small>
                    <b>{m.total}</b>
                  </div>
                ))}
              </div>
            </section>
            <section className="panel pad">
              <h2>Result distribution</h2>
              <div className="distribution">
                <div className="ring" style={{ background: gradient(a, true) }}>
                  <b>{a.rate}</b>
                </div>
                <div>
                  <p>🟢 Passed · {a.passed}</p>
                  <p>🔴 Failed · {a.failed}</p>
                  <p>⚪ Skipped · {a.skipped}</p>
                </div>
              </div>
            </section>
          </div>
          <section className="panel pad">
            <div className="row">
              <h2>Recent executions</h2>
              <Link className="jump" href={"/executions?" + filters}>
                View all →
              </Link>
            </div>
            <RunTable compact rows={rows.slice(0, 5)} />
          </section>
          <div className="breakdowns">
            {(["project", "environment"] as const).map((k) => (
              <section className="panel pad" key={k}>
                <h2>
                  {k === "project" ? "Browser / API" : "Environment"} pass rate
                </h2>
                {Array.from(new Set(rows.map((r) => r.request[k]))).map((v) => (
                  <Link
                    key={v}
                    className="row jump"
                    href={url(k === "project" ? k : "env", v, "/executions")}
                  >
                    {v}
                    <b>{stats(rows.filter((r) => r.request[k] === v)).rate}</b>
                  </Link>
                ))}
              </section>
            ))}
            <section className="panel pad">
              <h2>Most frequent failures</h2>
              {!failures.size && <p>No failed tests</p>}
              {[...failures]
                .sort((x, y) => y[1] - x[1])
                .slice(0, 5)
                .map(([name, count]) => (
                  <p key={name}>
                    {name} · {count}
                  </p>
                ))}
            </section>
          </div>
        </>
      )}
    </>
  );
}
