"use client";
import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { FolderOpen, Download } from "lucide-react";
import { usePortal } from "@/components/portal-shell";
import { Connection, CopyText, Heading } from "@/components/ui";
import { Refresh } from "@/components/run-history";

function Reports() {
  const { runs, connected, error } = usePortal();
  const query = useSearchParams();
  const [chosen, choose] = useState("");
  const ready = runs.filter((r) => ["PASSED", "FAILED"].includes(r.status));
  const requested = chosen || query.get("run");
  const run = requested ? ready.find((r) => r.id === requested) : ready[0];
  if (!connected)
    return (
      <section className="panel">
        <Connection description="Connect to find your completed runs and download their summaries." />
      </section>
    );
  return (
    <section className="panel">
      <div className="panel-title">
        <h2>
          <FolderOpen />
          Completed runs
        </h2>
        <Refresh />
      </div>
      <div className="stack pad">
        {error && (
          <p role="alert" className="err">
            {error}
          </p>
        )}
        {!ready.length ? (
          <p>Reports will appear here after a run finishes.</p>
        ) : (
          <>
            <label>
              Execution
              <select
                value={run?.id || ""}
                onChange={(e) => choose(e.target.value)}
              >
                {!run && (
                  <option value="" disabled>
                    Choose an available execution
                  </option>
                )}
                {ready.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.request.executionId} · {item.status} ·{" "}
                    {new Date(item.created_at).toLocaleString()} ·{" "}
                    {item.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
            {!run ? (
              <p>This run is no longer in the available history.</p>
            ) : (
              <>
                <div>
                  <a
                    className="secondary"
                    download={run.id + ".json"}
                    href={
                      "data:application/json;charset=utf-8," +
                      encodeURIComponent(JSON.stringify(run, null, 2))
                    }
                  >
                    <Download />
                    Download summary
                  </a>
                </div>
                <h3>On the runner machine</h3>
                <p>
                  Run these commands from the framework folder. Reports, traces
                  and video stay on that machine and may expire before the
                  history entry.
                </p>
                {[
                  ["Run folder", "artifacts/runs/" + run.id + "/"],
                  [
                    "Open Playwright HTML",
                    "npx playwright show-report artifacts/runs/" +
                      run.id +
                      "/playwright-report",
                  ],
                  [
                    "Generate Allure report",
                    "npm run allure:generate -- " + run.id,
                  ],
                  [
                    "Open generated Allure report",
                    "npm run allure:open -- " + run.id,
                  ],
                  [
                    "JUnit XML",
                    "artifacts/runs/" + run.id + "/junit/results.xml",
                  ],
                ].map(([name, text]) => (
                  <div className="report" key={name}>
                    <strong>{name}</strong>
                    <CopyText text={text} label={"Copy " + name} />
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export default function Artifacts() {
  return (
    <>
      <Heading
        title="Artifacts"
        description="Download test summaries and locate detailed reports for each run."
      />
      <Suspense fallback={<p>Loading reports...</p>}>
        <Reports />
      </Suspense>
    </>
  );
}
