"use client";

import {
  Activity,
  CheckCircle2,
  CircleAlert,
  Copy,
  Play,
  TerminalSquare,
} from "lucide-react";
import { useMemo, useState } from "react";
import { FieldLabel, MetricCard, PageHeader, Panel, StatusBadge } from "@/components/ui";
import {
  artifactChannels,
  executionHistory,
  failureCategories,
  reportInputs,
  summaryCards,
} from "@/lib/portal-data";
import {
  browserProjects,
  buildRunnerCommand,
  environments,
  type BrowserProject,
  type StagedExecution,
  type TestEnvironment,
} from "@/lib/execution-contract";

const projects = browserProjects.filter((item) => item !== "all");

const timeline = [
  {
    label: "Request received",
    detail: "Portal validates and normalizes the execution payload.",
    status: "complete",
    time: "00:00",
  },
  {
    label: "Runner command resolved",
    detail: "Environment, project, grep, workers, and headless flags are prepared.",
    status: "complete",
    time: "00:03",
  },
  {
    label: "Reporter stream attached",
    detail: "The portal expects framework events from the JSONL reporter channel.",
    status: "active",
    time: "01:18",
  },
  {
    label: "Artifact collection",
    detail: "HTML report, JSON results, traces, screenshots, and videos are collected after execution.",
    status: "pending",
    time: "--:--",
  },
];

export default function Home() {
  const [executionId, setExecutionId] = useState("portal-local-001");
  const [environment, setEnvironment] = useState<TestEnvironment>("qa");
  const [grep, setGrep] = useState("@reference");
  const [project, setProject] = useState<BrowserProject>("chromium");
  const [workers, setWorkers] = useState(2);
  const [headless, setHeadless] = useState(true);
  const [copied, setCopied] = useState(false);
  const [isStaging, setIsStaging] = useState(false);
  const [stagedExecution, setStagedExecution] = useState<StagedExecution | null>(null);
  const [requestStatus, setRequestStatus] = useState("Ready to stage a runner request.");

  const executionRequest = useMemo(
    () => ({ executionId, environment, project, grep, workers, headless }),
    [environment, executionId, grep, headless, project, workers]
  );

  const runnerCommand = useMemo(() => {
    const command = stagedExecution?.runner.command ?? buildRunnerCommand(executionRequest).command;
    return command.replace("node runner/", "node ../playwright-enterprise/runner/");
  }, [executionRequest, stagedExecution]);

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(runnerCommand);
      setRequestStatus("Runner command copied.");
    } catch {
      setRequestStatus("Clipboard permission blocked. Command preview is ready to select.");
    }

    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  async function stageExecution() {
    setIsStaging(true);
    setRequestStatus("Sending execution request to portal API.");

    try {
      const response = await fetch("/api/executions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(executionRequest),
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to stage execution request");
      }

      setStagedExecution(payload);
      setRequestStatus(
        `Execution ${payload.executionId} staged by API for ${payload.request.environment} with ${
          payload.request.project === "all" ? "all projects" : payload.request.project
        }.`
      );
    } catch (error) {
      setRequestStatus(error instanceof Error ? error.message : "Unable to stage execution request.");
    } finally {
      setIsStaging(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Execution Control"
        title="Stage and monitor Playwright runs"
        description="Create a validated execution request, hand it to the framework runner contract, and keep report artifact expectations visible from the first screen."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[360px_1fr]">
        <aside className="space-y-6">
          <Panel title="Runner Request" description="Parameters sent to the framework runner.">
            <div className="space-y-4 p-4">
              <label className="block">
                <FieldLabel>Execution ID</FieldLabel>
                <input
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
                  <FieldLabel>Browser Project</FieldLabel>
                  <select
                    value={project}
                    onChange={(event) => setProject(event.target.value as BrowserProject)}
                    className="mt-1 h-10 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none ring-[#2f7477]/20 transition focus:border-[var(--teal)] focus:ring-4"
                  >
                    <option value="all">all</option>
                    {projects.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block">
                <FieldLabel>Suite Filter</FieldLabel>
                <input
                  value={grep}
                  onChange={(event) => setGrep(event.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-[var(--line)] bg-white px-3 font-mono text-sm outline-none ring-[#2f7477]/20 transition focus:border-[var(--teal)] focus:ring-4"
                />
              </label>

              <label className="block">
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
                  checked={headless}
                  onChange={(event) => setHeadless(event.target.checked)}
                  className="size-4 accent-[var(--teal)]"
                />
              </label>

              <button
                onClick={stageExecution}
                disabled={isStaging}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[var(--teal)] px-4 text-sm font-semibold text-white transition hover:bg-[#286365] disabled:cursor-wait disabled:opacity-70"
              >
                <Play size={16} aria-hidden="true" />
                {isStaging ? "Staging Request" : "Stage Execution Request"}
              </button>

              <div className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[#3b4656]">
                {requestStatus}
              </div>
            </div>
          </Panel>

          <section className="rounded-lg border border-[#263347] bg-[#172033] text-white shadow-sm">
            <div className="border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2">
                <TerminalSquare size={17} />
                <h3 className="text-sm font-semibold">Runner Command</h3>
              </div>
              <p className="mt-1 text-xs text-white/60">Backend-safe command contract</p>
            </div>
            <div className="p-4">
              <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-md bg-black/25 p-3 font-mono text-xs leading-5 text-[#dbe7e9]">
                {runnerCommand}
              </pre>
              <button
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

          <Panel title="Execution Lifecycle" description={`${executionId} - ${environment} - ${grep} - ${project === "all" ? "browser matrix" : project}`}>
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px]">
              <div className="border-b border-[var(--line-soft)] p-4 lg:border-b-0 lg:border-r">
                <div className="space-y-4">
                  {timeline.map((item) => (
                    <div key={item.label} className="grid grid-cols-[28px_1fr_auto] gap-3">
                      <StatusDot status={item.status} />
                      <div>
                        <div className="text-sm font-semibold">{item.label}</div>
                        <div className="text-sm text-[var(--muted)]">{item.detail}</div>
                      </div>
                      <div className="font-mono text-xs text-[var(--muted)]">{item.time}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4">
                <h4 className="text-sm font-semibold">Artifact Channels</h4>
                <div className="mt-3 space-y-2 text-sm">
                  {artifactChannels.map((item) => (
                    <div key={item.path} className="rounded-md border border-[var(--line-soft)] px-3 py-2">
                      <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{item.label}</div>
                      <div className="mt-1 font-mono text-xs text-[#3b4656]">{item.path}</div>
                      <div className="mt-1 text-xs text-[var(--muted)]">{item.source}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Panel>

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

          <Panel title="Recent Executions" description="Current framework validation baseline and staged manual requests.">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse text-left text-sm">
                <thead className="bg-[var(--surface)] text-xs uppercase tracking-wide text-[var(--muted)]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Run ID</th>
                    <th className="px-4 py-3 font-semibold">Trigger</th>
                    <th className="px-4 py-3 font-semibold">Environment</th>
                    <th className="px-4 py-3 font-semibold">Browser Project</th>
                    <th className="px-4 py-3 font-semibold">Suite</th>
                    <th className="px-4 py-3 font-semibold">Tests</th>
                    <th className="px-4 py-3 font-semibold">Duration</th>
                    <th className="px-4 py-3 font-semibold">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {executionHistory.map((run) => (
                    <tr key={run.id} className="border-t border-[var(--line-soft)]">
                      <td className="px-4 py-3 font-mono text-xs">{run.id}</td>
                      <td className="px-4 py-3">{run.trigger}</td>
                      <td className="px-4 py-3">{run.env}</td>
                      <td className="px-4 py-3">{run.project}</td>
                      <td className="px-4 py-3 font-mono text-xs">{run.suite}</td>
                      <td className="px-4 py-3">{run.tests}</td>
                      <td className="px-4 py-3">{run.duration}</td>
                      <td className="px-4 py-3"><StatusBadge value={run.result} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </section>
      </div>
    </div>
  );
}

function StatusDot({ status }: { status: string }) {
  if (status === "complete") {
    return (
      <div className="mt-0.5 flex size-6 items-center justify-center rounded-full bg-[#e7f5ee] text-[#166943]">
        <CheckCircle2 size={15} aria-hidden="true" />
      </div>
    );
  }

  if (status === "active") {
    return (
      <div className="mt-0.5 flex size-6 items-center justify-center rounded-full bg-[#e8f0ff] text-[#285aa7]">
        <Activity size={15} aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="mt-0.5 flex size-6 items-center justify-center rounded-full bg-[#fff4dc] text-[#956111]">
      <CircleAlert size={15} aria-hidden="true" />
    </div>
  );
}
