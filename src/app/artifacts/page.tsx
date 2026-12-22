import { FileJson } from "lucide-react";
import { PageHeader, Panel, StatusBadge } from "@/components/ui";
import { artifactChannels, failureCategories, reportInputs } from "@/lib/portal-data";

export default function ArtifactsPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Reports"
        title="Artifacts"
        description="Queued reports stay on the runner. Replace artifacts/ with the run folder from execution history. Standalone reports use the reports directory."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <Panel title="Artifact Channels" description="Paths produced by the current Playwright framework contract.">
          <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2">
            {artifactChannels.map((item) => (
              <article key={item.path} className="rounded-lg border border-[var(--line-soft)] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <FileJson size={17} className="text-[var(--teal)]" />
                    <h3 className="text-sm font-semibold">{item.label}</h3>
                  </div>
                  <StatusBadge value={item.status} />
                </div>
                <div className="mt-3 rounded-md bg-[var(--surface)] px-3 py-2 font-mono text-xs text-[#3b4656]">
                  {item.path}
                </div>
                <p className="mt-2 text-sm text-[var(--muted)]">{item.source}</p>
              </article>
            ))}
          </div>
        </Panel>

        <Panel title="Failure Taxonomy" description="Reporter categories currently understood by the portal.">
          <div className="space-y-2 p-4">
            {failureCategories.map((item) => (
              <div key={item} className="rounded-md border border-[var(--line-soft)] px-3 py-2 font-mono text-xs text-[#3b4656]">
                {item}
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="mt-6">
        <Panel title="Report Inputs" description="Useful dashboards should be backed by one of these artifact sources.">
          <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-3">
            {reportInputs.map((item) => (
              <div key={item.label} className="rounded-md border border-[var(--line-soft)] px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold">{item.label}</div>
                  <StatusBadge value={item.status} />
                </div>
                <div className="mt-1 font-mono text-xs text-[var(--muted)]">{item.source}</div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
