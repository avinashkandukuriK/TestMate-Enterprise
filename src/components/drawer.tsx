"use client";

import {
  Play,
  SlidersHorizontal,
  Terminal,
  ChevronDown,
  RotateCcw,
} from "lucide-react";
import { usePortal } from "@/components/portal-shell";
import { Fields, CopyText } from "@/components/ui";
import { useEffect, useRef } from "react";
import { previewCommand } from "@/lib/execution-contract";

export function Drawer() {
  const {
    draft,
    online,
    setDrawer,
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
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-label="New execution"
      onCancel={() => setDrawer(false)}
    >
      <section>
        <div className="panel-title">
          <h2>
            <SlidersHorizontal />
            New execution
          </h2>
          <button className="secondary" onClick={() => setDrawer(false)}>
            Close
          </button>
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
              Execution name
              <input
                maxLength={80}
                value={draft.executionId}
                placeholder="e.g. checkout-smoke"
                onChange={(e) =>
                  prepare({ ...draft, executionId: e.target.value })
                }
              />
            </label>
            <label>
              Test type
              <select
                value={
                  draft.project === "api"
                    ? "api"
                    : draft.project === "all" &&
                        !["@ui", "@reference", "@web"].includes(draft.grep)
                      ? "combined"
                      : "ui"
                }
                onChange={(e) =>
                  prepare({
                    ...draft,
                    ...(e.target.value === "api"
                      ? { project: "api", grep: "@api" }
                      : e.target.value === "combined"
                        ? { project: "all", grep: "@regression" }
                        : { project: "chromium", grep: "@ui" }),
                  })
                }
              >
                <option value="ui">UI</option>
                <option value="api">API</option>
                <option value="combined">Combined</option>
              </select>
            </label>
            <Fields value={draft} onChange={prepare} />
          </fieldset>
          {connected && !online && (
            <p className="hint">
              No runner online. This run will wait in the queue for up to one
              hour.
            </p>
          )}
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
    </dialog>
  );
}
