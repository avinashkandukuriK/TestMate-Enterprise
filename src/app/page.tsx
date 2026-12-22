"use client";
import {
  Play,
  SlidersHorizontal,
  Terminal,
  ChevronDown,
  RotateCcw,
} from "lucide-react";
import { usePortal } from "@/components/portal-shell";
import { Heading, Fields, CopyText } from "@/components/ui";
import { RunHistory } from "@/components/run-history";
import { previewCommand } from "@/lib/execution-contract";

export default function Dashboard() {
  const {
    draft,
    defaults,
    prepare,
    connected,
    open,
    sending,
    enqueue,
    queued,
    notice,
    selected,
  } = usePortal();
  const { command, error } = previewCommand(draft);
  return (
    <>
      <Heading
        title="Dashboard"
        description="Configure a Playwright run and track its progress."
      />
      <div className="dashboard">
        <section className="panel">
          <div className="panel-title">
            <h2>
              <SlidersHorizontal />
              New test run
            </h2>
            <button
              className="link"
              disabled={sending}
              onClick={() => prepare(defaults)}
            >
              <RotateCcw />
              Reset
            </button>
          </div>
          <form
            className="pad stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (!error && !sending) {
                if (connected) void enqueue();
                else open();
              }
            }}
          >
            <fieldset className="stack" disabled={sending}>
              <label>
                Run label
                <input
                  maxLength={80}
                  value={draft.executionId}
                  placeholder="e.g. checkout-smoke"
                  onChange={(e) =>
                    prepare({ ...draft, executionId: e.target.value })
                  }
                />
              </label>
              <Fields value={draft} onChange={prepare} />
            </fieldset>
            {(error || notice) && (
              <p className="err" role="alert">
                {error || notice}
              </p>
            )}
            {queued && (
              <p role="status" className="success">
                {selected
                  ? selected.request.executionId + " · " + selected.status
                  : "Submitted. Refresh history to check progress."}
              </p>
            )}
            <button className="primary wide" disabled={sending || !!error}>
              <Play fill="currentColor" />
              {sending
                ? "Submitting..."
                : connected
                  ? "Run tests"
                  : "Connect to run tests"}
            </button>
          </form>
          <details className="manual">
            <summary>
              <Terminal />
              Run from the command line
              <ChevronDown />
            </summary>
            <p>
              From the framework folder in PowerShell or a POSIX shell. Manual
              runs stay local.
            </p>
            {command ? (
              <CopyText text={command} label="Copy test command" />
            ) : (
              <p>Correct the form to generate a command.</p>
            )}
          </details>
        </section>
        <div className="stack">
          <RunHistory compact />
          <section className="panel runner">
            <h2>
              <Terminal />
              Start the runner
            </h2>
            <p>
              In the Playwright folder on your test machine, run this command
              and keep the terminal open.
            </p>
            <CopyText text="npm run agent" label="Copy agent command" />
          </section>
        </div>
      </div>
    </>
  );
}
