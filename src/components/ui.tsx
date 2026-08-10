import { CheckCircle2, Clock3 } from "lucide-react";
import type { ReactNode } from "react";

type Tone = "green" | "blue" | "amber" | "slate";

const tones: Record<Tone, string> = {
  green: "bg-[#e7f5ee] text-[#166943]",
  blue: "bg-[#e8f0ff] text-[#285aa7]",
  amber: "bg-[#fff4dc] text-[#956111]",
  slate: "bg-[#eef2f6] text-[#405064]",
};

export function PageHeader({
  title,
  eyebrow,
  description,
}: {
  title: string;
  eyebrow: string;
  description: string;
}) {
  return (
    <div className="mb-6 flex flex-col gap-2">
      <div className="text-xs font-semibold uppercase tracking-wide text-[var(--teal)]">
        {eyebrow}
      </div>
      <h2 className="text-2xl font-semibold tracking-normal text-[var(--ink)]">{title}</h2>
      <p className="max-w-3xl text-sm leading-6 text-[var(--muted)]">{description}</p>
    </div>
  );
}

export function Panel({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-[var(--line)] bg-white shadow-sm">
      <div className="border-b border-[var(--line-soft)] px-4 py-3">
        <h3 className="text-base font-semibold">{title}</h3>
        {description ? <p className="mt-1 text-sm text-[var(--muted)]">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function MetricCard({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  tone: Tone;
}) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm text-[var(--muted)]">{label}</div>
          <div className="mt-1 text-xl font-semibold">{value}</div>
        </div>
        <div className={`flex size-9 items-center justify-center rounded-md ${tones[tone]}`}>{icon}</div>
      </div>
    </div>
  );
}

export function StatusBadge({ value }: { value: string }) {
  const positive = ["Passed", "Finished", "ready", "active", "online"].includes(value);
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--surface-strong)] px-2 py-1 text-xs font-medium text-[var(--ink)]">
      {positive ? <CheckCircle2 size={13} className="text-[#166943]" /> : <Clock3 size={13} className="text-[#956111]" />}
      {value}
    </span>
  );
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">{children}</span>;
}
