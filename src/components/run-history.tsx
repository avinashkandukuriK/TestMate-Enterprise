"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChevronDown,
  History,
  RefreshCw,
  Search,
  RotateCcw,
  Download,
} from "lucide-react";
import { usePortal, type Run } from "./portal-shell";
import { Connection } from "./ui";
import { projects } from "@/lib/portal-data";
import { previewCommand } from "@/lib/execution-contract";

export function Refresh() {
  const { refresh, loading } = usePortal();
  return (
    <button className="secondary" disabled={loading} onClick={() => refresh()}>
      <RefreshCw className={loading ? "spin" : ""} />
      Refresh
    </button>
  );
}

function RunRow({ run }: { run: Run }) {
  const { prepare } = usePortal();
  const router = useRouter();
  const passed = run.tests.filter((t) => t.status === "PASSED").length;
  const data = run.request;
  const url =
    "data:application/json;charset=utf-8," +
    encodeURIComponent(JSON.stringify(run, null, 2));
  return (
    <details className="run">
      <summary>
        <div>
          <strong>{data.executionId}</strong>
          <small>
            {data.environment.toUpperCase()} / {projects[data.project]} /{" "}
            {data.grep}
          </small>
        </div>
        <time>
          {new Date(run.created_at).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          })}
        </time>
        <span className={"badge " + run.status}>
          {run.status.toLowerCase()}
        </span>
        <ChevronDown />
      </summary>
      <div className="run-body">
        <p>
          {passed} of {run.tests.length} reported tests passed ·{" "}
          {(run.duration_ms / 1000).toFixed(1)} s · {data.workers} worker
          {data.workers === 1 ? "" : "s"}
        </p>
        <small>
          Run ID <code>{run.id}</code>
        </small>
        {run.status === "QUEUED" && (
          <p>
            Waiting for a runner. Start <code>npm run agent</code> on your test
            machine.
          </p>
        )}
        {run.status === "INTERRUPTED" && (
          <p>
            The job expired or the runner stopped reporting. Check your runner
            before retrying.
          </p>
        )}
        {run.tests.map((t, i) => (
          <div key={i} className="case">
            <span className={"badge " + t.status}>
              {t.status.toLowerCase()}
            </span>
            <div>
              {t.title}
              <small>
                {t.projectName} · {t.durationMs} ms · {t.retry} retries
              </small>
            </div>
          </div>
        ))}
        <div className="actions">
          {!previewCommand(data).error && (
            <button
              className="secondary"
              onClick={() => {
                prepare(data);
                router.push("/");
              }}
            >
              <RotateCcw />
              Reuse settings
            </button>
          )}
          <a className="secondary" href={url} download={run.id + ".json"}>
            <Download />
            Summary
          </a>
          {["PASSED", "FAILED"].includes(run.status) && (
            <Link className="link" href={"/artifacts?run=" + run.id}>
              Artifacts <ArrowRight />
            </Link>
          )}
        </div>
      </div>
    </details>
  );
}
export function RunHistory({ compact = false }: { compact?: boolean }) {
  const { connected, runs, error } = usePortal();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const matches = compact
    ? runs.slice(0, 4)
    : runs.filter(
        (run) =>
          (!status || run.status === status) &&
          [
            run.id,
            run.request.executionId,
            run.request.environment,
            run.request.project,
            run.request.grep,
          ]
            .join(" ")
            .toLowerCase()
            .includes(query.toLowerCase().trim()),
      );
  return (
    <section className="panel history">
      <div className="panel-title">
        <h2>
          <History />
          {compact ? "Recent executions" : "Run history"}
        </h2>
        {connected &&
          (compact ? (
            <Link className="link" href="/executions">
              View all <ArrowRight />
            </Link>
          ) : (
            <Refresh />
          ))}
      </div>
      {!connected ? (
        <Connection description="Use your operator token to queue tests and see results from your runner." />
      ) : (
        <>
          {error && (
            <div role="alert" className="err pad">
              {error} {compact && <Refresh />}
            </div>
          )}
          {!compact && (
            <div className="filters">
              <label>
                <Search />
                <input
                  aria-label="Search runs"
                  placeholder="Search runs, tags or projects"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <select
                aria-label="Filter by status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">All statuses</option>
                {["QUEUED", "RUNNING", "PASSED", "FAILED", "INTERRUPTED"].map(
                  (s) => (
                    <option key={s} value={s}>
                      {s[0] + s.slice(1).toLowerCase()}
                    </option>
                  ),
                )}
              </select>
            </div>
          )}
          {matches.map((run) => (
            <RunRow run={run} key={run.id} />
          ))}
          {!matches.length && (
            <div className="empty">
              <h3>{runs.length ? "No matching runs" : "No executions yet"}</h3>
              {runs.length ? (
                <button
                  className="secondary"
                  onClick={() => {
                    setQuery("");
                    setStatus("");
                  }}
                >
                  Clear filters
                </button>
              ) : compact ? (
                <p>Your first queued test will appear here.</p>
              ) : (
                <Link className="primary" href="/">
                  Configure a run
                </Link>
              )}
            </div>
          )}
          <div className="foot">
            {runs.some((r) => ["QUEUED", "RUNNING"].includes(r.status))
              ? "Active runs refresh every 8 seconds."
              : "Select a run for details."}
            {compact && <Refresh />}
          </div>
        </>
      )}
    </section>
  );
}
