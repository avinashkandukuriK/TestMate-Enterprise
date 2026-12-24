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
import {
  blocked,
  normalize,
  kind,
  choices,
  settle,
  githubBlocked,
} from "@/lib/policy";
import { suites } from "@/lib/portal-data";
import { previewCommand } from "@/lib/execution-contract";

export function Drawer() {
  const {
    project,
    previewRole,
    draft,
    config,
    role,
    available,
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
  const github = settle(config, draft).place === "github";
  const unavailable = githubBlocked(config, draft.environment);
  const preview = previewCommand(draft);
  const error =
    (previewRole ? "Preview is read-only." : "") ||
    preview.error ||
    blocked(config, settle(config, draft), role);
  const command = error ? null : preview.command;
  const online = available.some((a) =>
    !a.projects?.length || draft.project === "all"
      ? !a.projects?.length || a.projects.length >= 5
      : a.projects.includes(draft.project),
  );
  const typeOptions = suites
    .flatMap((s) =>
      choices(config, draft.environment, s.tag).map((project) => ({
        tag: s.tag,
        project,
        type:
          project === "api"
            ? "API"
            : project === "all" && kind(s.tag) === "Combined"
              ? "Combined"
              : "UI",
      })),
    )
    .filter((t, i, a) => a.findIndex((v) => v.type === t.type) === i);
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
            onClick={() => prepare(normalize(config, defaults))}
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
          <div className="scopeNote">
            Project · {project?.name} ({project?.key.toUpperCase()})<br />
            Environment · {draft.environment.toUpperCase()}
          </div>
          <fieldset className="stack" disabled={sending}>
            {config.github && (
              <fieldset className="places">
                <legend>Run on</legend>
                <label>
                  <input
                    type="radio"
                    name="place"
                    checked={github}
                    disabled={!!unavailable}
                    onChange={() => prepare({ ...draft, place: "github" })}
                  />
                  <span>
                    <b>GitHub (default)</b>
                    <small>
                      {unavailable ||
                        "Free online machine. Shows the stage, then the full results."}
                    </small>
                  </span>
                </label>
                <label>
                  <input
                    type="radio"
                    name="place"
                    checked={!github}
                    onChange={() => prepare({ ...draft, place: "local" })}
                  />
                  <span>
                    <b>Local</b>
                    <small>
                      Uses the runner on your PC. For internal apps, or to watch
                      each test.
                    </small>
                  </span>
                </label>
              </fieldset>
            )}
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
                    ? "API"
                    : draft.project === "all" && kind(draft.grep) === "Combined"
                      ? "Combined"
                      : "UI"
                }
                onChange={(e) => {
                  const option = typeOptions.find(
                    (t) => t.type === e.target.value,
                  );
                  if (option)
                    prepare({
                      ...draft,
                      grep: option.tag,
                      project: option.project,
                    });
                }}
              >
                {typeOptions.map((t) => (
                  <option key={t.type}>{t.type}</option>
                ))}
              </select>
            </label>
            <Fields value={draft} onChange={prepare} hidden={github} />
          </fieldset>
          {connected && !github && !online && (
            <p className="hint">
              No compatible idle runner. This run will wait in the queue for up
              to one hour.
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
                ? !config.github
                  ? "Run tests"
                  : github
                    ? "Run tests on GitHub"
                    : "Run tests locally"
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
