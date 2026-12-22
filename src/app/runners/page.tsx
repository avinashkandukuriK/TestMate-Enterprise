"use client";
import Link from "next/link";
import { Heading, Connection, CopyText } from "@/components/ui";
import { usePortal } from "@/components/portal-shell";
import { numberOf, Refresh } from "@/components/metrics";
export default function Runners() {
  const { connected, agents, runs, date, now } = usePortal();
  return (
    <>
      <Heading
        title="Runners"
        description="Agents check the queue from your test machines. A runner is offline after 75 seconds without a heartbeat."
      />
      <div className="stack">
        {connected ? (
          <section className="panel pad stack">
            <div className="row">
              <h2>Runner activity</h2>
              <Refresh />
            </div>
            {!agents.length && <p>No runner has checked in yet.</p>}
            {agents.map((a) => {
              const job = runs.find(
                  (r) =>
                    r.runner === a.name &&
                    (r.status === "RUNNING" || r.report === "Generating"),
                ),
                online = now - a.seen < 75000;
              return (
                <div className="row" key={a.name}>
                  <div>
                    <h3>
                      {a.name} · {a.os}
                    </h3>
                    <p>Last heartbeat · {date(a.seen)}</p>
                  </div>
                  {job && (
                    <Link className="jump" href={"/executions/" + job.id}>
                      {numberOf(job)} →
                    </Link>
                  )}
                  <span
                    className={"badge " + (online ? "PASSED" : "INTERRUPTED")}
                  >
                    {!online ? "Offline" : job ? "Busy" : "Online"}
                  </span>
                </div>
              );
            })}
          </section>
        ) : (
          <Connection description="Connect to see runner status." />
        )}
        <section className="panel pad stack">
          <h2>Set up a runner</h2>
          <p>
            In the Playwright checkout, use Node 24, run npm ci and install the
            required Playwright browsers. Configure TESTMATE_URL and
            TESTMATE_RUNNER_TOKEN in .env.runner. Give each machine a distinct
            TESTMATE_RUNNER_NAME.
          </p>
          <CopyText text="npm run agent" label="Copy agent command" />
          <p>
            Keep the terminal open. If the runner is offline, check the portal
            URL, token and network. Restart the agent after an hour of
            inactivity.
          </p>
        </section>
      </div>
    </>
  );
}
