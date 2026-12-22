"use client";
import { useRef, useEffect, useState, type ReactNode } from "react";
import Link from "@/components/project-link";
import { X } from "lucide-react";
import { usePortal, type Run } from "./portal-shell";
import { Badge, numberOf } from "./metrics";
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} className="drawer" onCancel={close}>
      <div className="panel-title">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <div className="pad stack">{children}</div>
    </dialog>
  );
}
export function Toggle({
  name,
  on,
  click,
}: {
  name: string;
  on: boolean;
  click: () => void;
}) {
  return (
    <button
      type="button"
      className="ws-switch"
      role="switch"
      aria-label={name}
      aria-checked={on}
      onClick={click}
    />
  );
}
export function Counts({ items }: { items: [string, string | number][] }) {
  return (
    <div className="metrics ws-counts">
      {items.map(([k, n]) => (
        <div key={k} className="panel">
          {k}
          <strong>{n}</strong>
        </div>
      ))}
    </div>
  );
}
export function Recent({ list }: { list: Run[] }) {
  const { date } = usePortal();
  return (
    <>
      <h3>Recent executions</h3>
      {list.length ? (
        list.slice(0, 8).map((r) => (
          <Link
            key={r.id}
            className="row ws-record"
            href={"/executions/" + r.id}
          >
            <div>
              <b className="jump">{numberOf(r)}</b> · {r.request.executionId}
              <small>{date(r.created_at)}</small>
            </div>
            <Badge status={r.status} />
          </Link>
        ))
      ) : (
        <p>No executions in retained history.</p>
      )}
    </>
  );
}
export function Commit({
  change,
  children,
  done,
  label = "Save changes",
  disabled = false,
}: {
  change: object;
  children?: ReactNode;
  done: (key?: string) => void;
  label?: string;
  disabled?: boolean;
}) {
  const { modify, config, previewRole } = usePortal();
  const [revision, setRevision] = useState(config.revision);
  const [busy, set] = useState(false),
    [error, show] = useState("");
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        set(true);
        show("");
        try {
          const result = await modify({ ...change, revision });
          setRevision(result.revision);
          done(result.key);
        } catch (err) {
          show(err instanceof Error ? err.message : "Update failed.");
        } finally {
          set(false);
        }
      }}
    >
      {children}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <button disabled={!!previewRole || busy || disabled} className="primary">
        {busy ? "Saving…" : label}
      </button>
    </form>
  );
}
