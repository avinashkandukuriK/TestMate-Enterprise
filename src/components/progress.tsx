"use client";
import { Check } from "lucide-react";
import type { Run } from "./portal-shell";

export const isGithub = (r: Run) => r.request.place === "github";
export const placeName = (r: Run) => (isGithub(r) ? "GitHub" : "Local");
// Repeats a run in the same place, unless the person changes it in the form.
export const again = (r: Run) => ({
  ...r.request,
  place: r.request.place ?? ("local" as const),
});

const github = [
  ["Sent to GitHub", "Waiting for a free machine"],
  ["Preparing the machine", "Installing only the browser you chose"],
  ["Running tests", "Individual results appear when the run finishes"],
  ["Collecting the report", "Copying the results to TestMate"],
];
const local = [
  ["Waiting for the local runner", "The runner on your PC picks up the run"],
  ["Running tests", "Results appear in Test results as they happen"],
  ["Building the report", "Preparing the Allure report"],
];

function position(r: Run) {
  if (r.report === "Generating") return 2;
  if (!isGithub(r))
    return r.status === "QUEUED" ? 0 : r.status === "RUNNING" ? 1 : -1;
  if (!["QUEUED", "RUNNING"].includes(r.status)) return -1;
  return Math.max(
    0,
    ["SENT", "PREPARING", "TESTS", "COLLECTING"].indexOf(r.stage || "SENT"),
  );
}

export function Progress({ run }: { run: Run }) {
  const at = position(run);
  if (at < 0) return null;
  return (
    <ol className="progress" aria-label="Progress">
      {(isGithub(run) ? github : local).map(([name, hint], i) => (
        <li
          key={name}
          className={i < at ? "done" : i === at ? "now" : ""}
          aria-current={i === at ? "step" : undefined}
        >
          <span aria-hidden="true">{i < at ? <Check /> : i + 1}</span>
          <div>
            {name}
            {i === at && (
              <small>
                {isGithub(run) && i === 0 && !run.stage
                  ? "Waiting for one of three GitHub places, or for GitHub to answer"
                  : hint}
              </small>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
