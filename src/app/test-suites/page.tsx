import { PageHeader, Panel, StatusBadge } from "@/components/ui";
import { testSuites } from "@/lib/portal-data";

export default function TestSuitesPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Coverage"
        title="Test Suites"
        description="Suites are represented by stable grep tags so manual and portal-triggered execution use the same framework contract."
      />

      <Panel title="Suite Catalog" description="Keep only suites that can be executed or intentionally planned.">
        <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-3">
          {testSuites.map((suite) => (
            <article key={suite.tag} className="rounded-lg border border-[var(--line-soft)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-xs text-[var(--teal)]">{suite.tag}</div>
                  <h3 className="mt-2 text-base font-semibold">{suite.name}</h3>
                </div>
                <StatusBadge value={suite.status} />
              </div>
              <p className="mt-3 text-sm text-[var(--muted)]">{suite.scope}</p>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Cases</dt>
                  <dd className="mt-1 font-semibold">{suite.cases}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Default Project</dt>
                  <dd className="mt-1 font-semibold">{suite.defaultProject}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </Panel>
    </div>
  );
}
