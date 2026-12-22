"use client";

import { useEffect, useState } from "react";
import { Panel } from "@/components/ui";
import type { ExecutionRequest } from "@/lib/execution-contract";

type Run = {
  id: string;
  status: string;
  created_at: number;
  duration_ms: number;
  request: ExecutionRequest;
  tests: { title: string; projectName: string; durationMs: number; retry: number; status: string }[];
};

export function useOperator() {
  const [token, setToken] = useState("");
  const [key, setKey] = useState(0);
  const refresh = () => setKey(value => value + 1);
  return { token, setToken, refresh, revision: key };
}

export function RunHistory({ operator }: { operator: ReturnType<typeof useOperator> }) {
  const { token, setToken, revision } = operator;
  const [runs, setRuns] = useState<Run[]>([]);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response = await fetch("/api/runs/history", {
          method: "POST", signal: controller.signal, headers: { Authorization: "Bearer " + token },
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "History unavailable");
        if (controller.signal.aborted) return;
        setError("");
        setRuns(data.runs);
        if (data.runs.some((run: Run) => ["QUEUED", "RUNNING"].includes(run.status))) {
          timer = setTimeout(load, 8000);
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "History unavailable");
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [token, revision]);

  return (
    <Panel title="Execution history" description="Latest 30 runs from the last 10 days. Active runs refresh every 8 seconds.">
      <div className="space-y-3 p-4 text-sm">
        {token ? (
          <div className="flex gap-4 font-medium text-[var(--teal)]">
            <button onClick={operator.refresh}>Refresh</button>
            <button onClick={() => { setToken(""); setRuns([]); setError(""); }}>Disconnect</button>
          </div>
        ) : (
          <form className="flex flex-wrap gap-2" onSubmit={event => {
            event.preventDefault();
            setToken(draft.trim());
            setDraft("");
          }}>
            <input type="password" required autoComplete="off" placeholder="Operator token"
              aria-label="Operator token" value={draft} onChange={event => setDraft(event.target.value)}
              className="min-w-0 flex-1 rounded-md border border-[var(--line)] p-2" />
            <button className="rounded-md bg-[var(--teal)] px-4 py-2 text-white">Connect</button>
          </form>
        )}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {token && !error && !runs.length && <p>No runs to show.</p>}
        {runs.map(run => (
          <details key={run.id} className="rounded-md border border-[var(--line)] p-3">
            <summary className="cursor-pointer">
              <strong className={run.status === "PASSED" ? "text-green-700" :
                ["FAILED","INTERRUPTED"].includes(run.status) ? "text-red-700" : "text-blue-700"}>{run.status}</strong>
              {" "}{run.request.executionId} / {run.request.project} / {run.request.grep}
              <div className="mt-1 text-xs text-[var(--muted)]">
                {new Date(run.created_at).toLocaleString()} · {run.request.environment} · {run.tests.length} completed · {(run.duration_ms / 1000).toFixed(1)} s
              </div>
            </summary>
            <p className="my-2 break-all font-mono text-xs">artifacts/runs/{run.id}/</p>
            {run.status === "QUEUED" && <p>Waiting for a runner. Start npm run agent in the framework checkout.</p>}
            {run.tests.map((result, index) => (
              <div className="border-t border-[var(--line)] py-2" key={index}>
                {result.status} · {result.projectName} · {result.title} · {result.durationMs} ms · retries {result.retry}
              </div>
            ))}
          </details>
        ))}
      </div>
    </Panel>
  );
}
