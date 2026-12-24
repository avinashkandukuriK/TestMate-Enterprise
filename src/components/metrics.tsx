"use client";
import { useState, type ReactNode } from "react";
import { usePortal, type Run } from "./portal-shell";
import { RefreshCw } from "lucide-react";
export type Result = Run["tests"][number];
export const complete = (r: Run) => ["PASSED", "FAILED"].includes(r.status);
export const numberOf = (r: Run) =>
  (r.projectKey ? r.projectKey.toUpperCase() + "-" : "") +
  "EXE-" +
  r.number.toString(36).toUpperCase();
export const statusOf = (t: Result) =>
  ["PASSED", "SKIPPED"].includes(t.status) ? t.status : "FAILED";
export const duration = (ms: number) =>
  ms >= 60000
    ? Math.floor(ms / 60000) + "m " + Math.floor((ms % 60000) / 1000) + "s"
    : ms < 1000
      ? ms + " ms"
      : (ms / 1000).toFixed(1) + "s";
export function stats(rows: Run[]) {
  const finished = rows.filter(complete),
    tests = finished.flatMap((r) => r.tests);
  const count = (key: "passed" | "skipped" | "total") =>
    finished.reduce(
      (sum, r) =>
        sum +
        (r.counts
          ? r.counts[key]
          : key === "total"
            ? r.tests.length
            : r.tests.filter((t) => t.status === key.toUpperCase()).length),
      0,
    );
  const passed = count("passed"),
    skipped = count("skipped"),
    total = count("total"),
    failed = total - passed - skipped;
  return {
    passed,
    failed,
    skipped,
    total,
    rate: total ? Math.round((100 * passed) / total) + "%" : "—",
    avg: finished.length
      ? duration(
          finished.reduce((n, r) => n + r.duration_ms, 0) / finished.length,
        )
      : "—",
    tests,
  };
}
export const statusName = (status: string) =>
  status === "NOT_STARTED" ? "could not start" : status.toLowerCase();
export function Badge({ status }: { status: string }) {
  return <span className={"badge " + status}>{statusName(status)}</span>;
}
export function Refresh() {
  const { loading, refresh } = usePortal();
  return (
    <button className="secondary" disabled={loading} onClick={() => refresh()}>
      <RefreshCw className={loading ? "spin" : ""} />
      Refresh
    </button>
  );
}
export function Select({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: string;
  options: [string, string][];
  change: (s: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      {options.map(([v, l]) => (
        <option value={v} key={v}>
          {l}
        </option>
      ))}
    </select>
  );
}
export function Pages<T>({
  items,
  children,
  initial = 10,
  noun,
}: {
  items: T[];
  children: (rows: T[]) => ReactNode;
  initial?: number;
  noun: string;
}) {
  const [size, setSize] = useState(initial),
    [page, setPage] = useState(0);
  const pos = Math.min(page, Math.max(0, Math.ceil(items.length / size) - 1)),
    start = pos * size;
  return (
    <>
      {items.length ? (
        children(items.slice(start, start + size))
      ) : (
        <p className="pad">No matching {noun}.</p>
      )}
      <div className="row pager">
        <small aria-live="polite">
          {items.length ? start + 1 : 0}–{Math.min(start + size, items.length)}{" "}
          of {items.length} {noun}
        </small>
        <div className="tools">
          <Select
            label="Page size"
            options={[5, 10, 25, 50].map((v) => [String(v), v + " per page"])}
            value={String(size)}
            change={(s) => {
              setSize(+s);
              setPage(0);
            }}
          />
          <button
            className="secondary"
            disabled={!pos}
            onClick={() => setPage(pos - 1)}
          >
            Previous
          </button>
          <button
            className="secondary"
            disabled={start + size >= items.length}
            onClick={() => setPage(pos + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </>
  );
}
export function download(name: string, data: Blob) {
  const url = URL.createObjectURL(data),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export function csv(name: string, rows: (string | number)[][]) {
  const content = rows
    .map((row) =>
      row
        .map((cell) => {
          const s = String(cell);
          return (
            '"' +
            (/^\s*[=+@-]/.test(s) ? "'" : "") +
            s.replaceAll('"', '""') +
            '"'
          );
        })
        .join(","),
    )
    .join("\r\n");
  download(
    name + ".csv",
    new Blob(["\ufeff", content], { type: "text/csv;charset=utf-8" }),
  );
}
