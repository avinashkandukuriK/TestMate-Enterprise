"use client";

import { Copy, Play, TerminalSquare } from "lucide-react";
import { RunHistory, useOperator } from "@/components/run-history";
import { useState } from "react";
import { FieldLabel, MetricCard, PageHeader, Panel, StatusBadge } from "@/components/ui";
import {
  failureCategories,
  reportInputs,
  summaryCards,
} from "@/lib/portal-data";
import {
  browserProjects,
  previewCommand,
  remoteTags,
  environments,
  type BrowserProject,
  type TestEnvironment,
} from "@/lib/execution-contract";

export default function Home() {
  const operator = useOperator();
  const [executionId, setExecutionId] = useState("reference");
  const [environment, setEnvironment] = useState<TestEnvironment>("qa");
  const [grep, setGrep] = useState("@reference");
  const [project, setProject] = useState<BrowserProject>("chromium");
  const [workers, setWorkers] = useState(2);
  const [headless, setHeadless] = useState(true);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [requestStatus, setRequestStatus] = useState("Choose a supported tag to run tests.");

  const executionRequest = { executionId, environment, project, grep, workers, headless };
  const { command: runnerCommand, error } = previewCommand(executionRequest);

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(runnerCommand);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
      setRequestStatus("Runner command copied.");
    } catch {
      setRequestStatus("Clipboard permission blocked. Command preview is ready to select.");
    }
  }

  async function queueRun() {
    setSubmitting(true);
    setRequestStatus("Submitting run...");
    try {
      const response = await fetch("/api/runs/enqueue", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + operator.token },
        body: JSON.stringify({ ...executionRequest, id: crypto.randomUUID() }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Unable to queue execution");
      setRequestStatus("Queued " + payload.id + ". See execution history for progress.");
      operator.refresh();
    } catch (error) {
      setRequestStatus(error instanceof Error ? error.message : "Unable to queue execution.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Execution Control"
        title="Run Playwright tests"
        description="Connect with your operator token and start the agent on your test machine. You can also copy a command to run manually."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[360px_1fr]">
        <aside className="space-y-6">
          <Panel title="Runner Request" description="Choose a browser or api for browser-free tests.">
            <fieldset
              disabled={submitting}
              onChange={() => {
                setCopied(false);
                setRequestStatus("Choose a supported tag to run tests.");
              }}
              className="min-w-0 space-y-4 p-4"
            >
              <label className="block">
                <FieldLabel>Run label</FieldLabel>
                <input
                  maxLength={80}
                  value={executionId}
                  onChange={(event) => setExecutionId(event.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none ring-[#2f7477]/20 transition focus:border-[var(--teal)] focus:ring-4"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <FieldLabel>Environment</FieldLabel>
                  <select
                    value={environment}
                    onChange={(event) => setEnvironment(event.target.value as TestEnvironment)}
                    className="mt-1 h-10 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none ring-[#2f7477]/20 transition focus:border-[var(--teal)] focus:ring-4"
                  >
                    {environments.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <FieldLabel>Test project</FieldLabel>
                  <select
                    value={project}
                    onChange={(event) => {
                      const next = event.target.value as BrowserProject;
                      setProject(next);
                      if (next === "api") setGrep("@api");
                      else if (grep === "@api") setGrep("@reference");
                    }}
                    className="mt-1 h-10 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none ring-[#2f7477]/20 transition focus:border-[var(--teal)] focus:ring-4"
                  >
                    {browserProjects.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block">
                <FieldLabel>Suite filter</FieldLabel>
                <input
                  list="remote-tags"
                  value={grep}
                  onChange={(event) => {
                    setGrep(event.target.value);
                    if (event.target.value === "@api") setProject("api");
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-[var(--line)] bg-white px-3 font-mono text-sm outline-none ring-[#2f7477]/20 transition focus:border-[var(--teal)] focus:ring-4"
                />
              </label>

              <label className="block">
                <datalist id="remote-tags">{remoteTags.map(tag => <option key={tag} value={tag} />)}</datalist>
                <FieldLabel>Parallel Workers</FieldLabel>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={workers}
                  onChange={(event) => setWorkers(Number(event.target.value))}
                  className="mt-1 h-10 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none ring-[#2f7477]/20 transition focus:border-[var(--teal)] focus:ring-4"
                />
              </label>

              <label className="flex items-center justify-between rounded-md border border-[var(--line)] px-3 py-2 text-sm">
                <span>Headless Browser</span>
                <input
                  type="checkbox"
                  disabled={project === "api"}
                  checked={headless}
                  onChange={(event) => setHeadless(event.target.checked)}
                  className="size-4 accent-[var(--teal)]"
                />
              </label>

              <button
                onClick={queueRun}
                disabled={submitting || !!error || !operator.token || !remoteTags.includes(grep)}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[var(--teal)] px-4 text-sm font-semibold text-white transition hover:bg-[#286365] disabled:cursor-not-allowed disabled:opacity-70"
              >
                <Play size={16} aria-hidden="true" />
                {submitting ? "Submitting..." : "Run tests"}
              </button>

              <div className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[#3b4656]">
                <span role="status">{error ?? (!operator.token ? "Connect with your operator token to queue a run." : !remoteTags.includes(grep) ? "For remote runs use " + remoteTags.join(", ") : requestStatus)}</span>
              </div>
            </fieldset>
          </Panel>

          <section className="rounded-lg border border-[#263347] bg-[#172033] text-white shadow-sm">
            <div className="border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2">
                <TerminalSquare size={17} />
                <h3 className="text-sm font-semibold">Runner Command</h3>
              </div>
              <p className="mt-1 text-xs text-white/60">Run from the framework root in PowerShell or a POSIX shell</p>
            </div>
            <div className="p-4">
              <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-md bg-black/25 p-3 font-mono text-xs leading-5 text-[#dbe7e9]">
                {error ?? runnerCommand}
              </pre>
              <button
                disabled={!runnerCommand || submitting}
                onClick={copyCommand}
                className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-md border border-white/15 px-3 text-sm font-medium text-white transition hover:bg-white/10"
              >
                <Copy size={15} aria-hidden="true" />
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </section>
        </aside>

        <section className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            {summaryCards.map((card) => {
              const Icon = card.icon;
              return <MetricCard key={card.label} label={card.label} value={card.value} icon={<Icon size={18} />} tone={card.tone} />;
            })}
          </div>

          <RunHistory operator={operator} />

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Panel title="Report Inputs" description="Dashboard sections map to framework artifacts first.">
              <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                {reportInputs.map((item) => (
                  <div key={item.label} className="rounded-md border border-[var(--line-soft)] px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold">{item.label}</div>
                      <StatusBadge value={item.status} />
                    </div>
                    <div className="mt-1 font-mono text-xs text-[var(--muted)]">{item.source}</div>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel title="Failure Categories" description="Reporter classifications available to the portal today.">
              <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                {failureCategories.map((item) => (
                  <div key={item} className="rounded-md border border-[var(--line-soft)] px-3 py-2 font-mono text-xs text-[#3b4656]">
                    {item}
                  </div>
                ))}
              </div>
            </Panel>
          </div>

        </section>
      </div>
    </div>
  );
}
