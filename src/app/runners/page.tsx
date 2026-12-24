"use client";
import { useState } from "react";
import Link from "@/components/project-link";
import { Monitor, Wrench } from "lucide-react";
import { Heading, Connection, CopyText } from "@/components/ui";
import { usePortal, type Agent } from "@/components/portal-shell";
import { numberOf, Refresh, complete } from "@/components/metrics";
import { Counts, Commit, Recent, Sheet, Toggle } from "@/components/management";
export default function Runners() {
  const {
    agents,
    project,
    connected,
    config,
    date,
    now,
    offlineAfter,
    available,
    runs,
  } = usePortal();
  const [view, show] = useState(""),
    [name, pick] = useState(""),
    [message, set] = useState("");
  function open(a: Agent, v: string) {
    pick(a.name);
    show(v);
    set("");
  }
  const job = (a: Agent) =>
    runs.find(
      (r) =>
        r.runner === a.name &&
        (r.status === "RUNNING" || r.report === "Generating"),
    );
  const selected = agents.find((a) => a.name === name),
    list = runs.filter((r) => r.runner === name);
  const offline = (a: Agent) => now - a.seen >= offlineAfter;
  function age(a: Agent) {
    const secs = Math.max(0, Math.floor((now - a.seen) / 1000));
    return secs < 60
      ? secs + "s ago"
      : secs < 3600
        ? Math.floor(secs / 60) + "m ago"
        : date(a.seen);
  }
  return (
    <>
      <div className="row">
        <Heading
          title="Runners"
          description="Monitor connectivity, current jobs and runner availability."
        />
        <button className="secondary" onClick={() => show("setup")}>
          <Wrench />
          Setup guide
        </button>
      </div>
      {!connected ? (
        <Connection description="Connect to see your runner status." />
      ) : (
        <>
          <Counts
            items={[
              ["Recent runners", agents.length],
              ["Available", available.length],
              ["Busy", agents.filter((a) => job(a) && !offline(a)).length],
              ["Offline", agents.filter(offline).length],
            ]}
          />
          <section className="panel pad stack">
            <div className="row">
              <h2>Runner activity</h2>
              <Refresh />
            </div>
            <p role="status">{message}</p>
            {!agents.length ? (
              <p>No runner has checked in yet.</p>
            ) : (
              <div className="scroll ws-table">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Runner",
                        "Connection",
                        "Activity",
                        "Last heartbeat",
                        "Accept jobs",
                        "Actions",
                      ].map((s) => (
                        <th key={s}>{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {agents.map((a) => {
                      const r = job(a),
                        enabled = !config.stopped.includes(a.name);
                      return (
                        <tr key={a.name}>
                          <td>
                            <div className="ws-id">
                              <span className="tile">
                                <Monitor />
                              </span>
                              <div>
                                <b>{a.name}</b>
                                <small>{a.os}</small>
                              </div>
                            </div>
                          </td>
                          <td data-label="Connection">
                            <span
                              className={
                                "badge " +
                                (offline(a) ? "INTERRUPTED" : "PASSED")
                              }
                            >
                              {offline(a) ? "Offline" : "Online"}
                            </span>
                          </td>
                          <td data-label="Activity">
                            {r ? (
                              <Link
                                className="jump"
                                href={"/executions/" + r.id}
                              >
                                {!enabled
                                  ? "Draining"
                                  : r.report === "Generating"
                                    ? "Reporting"
                                    : "Busy"}{" "}
                                · {numberOf(r)}
                              </Link>
                            ) : !enabled ? (
                              "Paused"
                            ) : offline(a) ? (
                              "Unavailable"
                            ) : (
                              "Idle"
                            )}
                          </td>
                          <td data-label="Heartbeat" title={date(a.seen)}>
                            {age(a)}
                          </td>
                          <td data-label="Accept jobs">
                            {config.rights?.includes("runner") ? (
                              <Toggle
                                name={a.name}
                                on={enabled}
                                click={() => open(a, "pause")}
                              />
                            ) : enabled ? (
                              "Yes"
                            ) : (
                              "No"
                            )}
                          </td>
                          <td>
                            <button
                              className="secondary"
                              onClick={() => open(a, "detail")}
                            >
                              Details
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="hint">
              A runner is offline after{" "}
              {offlineAfter < 120000
                ? offlineAfter / 1000 + " seconds"
                : offlineAfter / 60000 + " minutes"}{" "}
              without a heartbeat. Pausing a busy runner lets its current work
              finish.
            </p>
          </section>
          {!available.length && (
            <p className="note">
              No idle runner available. New jobs wait for a compatible machine.
            </p>
          )}
        </>
      )}
      {view === "setup" && (
        <Sheet title="Set up a runner" close={() => show("")}>
          <h3>1. Prepare the machine</h3>
          <p>
            In the automation checkout, use Node 24, install dependencies with
            npm ci and install the Playwright browsers.
          </p>
          <h3>2. Configure the agent</h3>
          <p>
            Set <code>TESTMATE_PROJECT_ID={project?.key}</code>, TESTMATE_URL,
            the project’s TESTMATE_RUNNER_TOKEN and a unique
            TESTMATE_RUNNER_NAME in .env.runner. For URL overrides, configure
            the matching allowlist in the runner guide.
          </p>
          <h3>3. Start the runner</h3>
          <CopyText text="npm run agent" label="Copy agent command" />
          <p>
            Keep the terminal open. If the machine stays offline, check the URL
            and credentials. Restart after an hour of inactivity.
          </p>
        </Sheet>
      )}
      {selected && view === "detail" && (
        <Sheet title={name} close={() => show("")}>
          <p>
            {selected.os} · Playwright {selected.version || "version unknown"}
            <br />
            Last heartbeat · {date(selected.seen)}
          </p>
          <h3>Detected projects</h3>
          <p>
            {selected.projects.join(", ") ||
              "Update the runner to publish capabilities."}
          </p>
          <p>
            {list.filter(complete).length} completed ·{" "}
            {list.filter((r) => r.status === "FAILED").length} failed
          </p>
          <Recent list={list} />
        </Sheet>
      )}
      {selected && view === "pause" && config.rights?.includes("runner") && (
        <Sheet title={name} close={() => show("")}>
          <p>
            Existing jobs can finish. This controls whether the runner can claim
            new jobs.
          </p>
          <Commit
            change={{
              kind: "runner",
              name,
              enabled: config.stopped.includes(name),
            }}
            done={() => {
              set("Runner policy saved.");
              show("");
            }}
            label={
              config.stopped.includes(name) ? "Resume runner" : "Pause runner"
            }
          />
        </Sheet>
      )}
    </>
  );
}
