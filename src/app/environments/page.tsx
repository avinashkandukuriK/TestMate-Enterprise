import { PageHeader, Panel, StatusBadge } from "@/components/ui";
import { environmentRows } from "@/lib/portal-data";

export default function EnvironmentsPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Configuration"
        title="Environments"
        description="Environment names are validated by the portal API before a runner command is created. SauceDemo QA remains the public default."
      />

      <Panel title="Environment Matrix" description="URLs and secrets should be moved behind backend configuration as the portal matures.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead className="bg-[var(--surface)] text-xs uppercase tracking-wide text-[var(--muted)]">
              <tr>
                <th className="px-4 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">App URL</th>
                <th className="px-4 py-3 font-semibold">Purpose</th>
                <th className="px-4 py-3 font-semibold">Secrets</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {environmentRows.map((env) => (
                <tr key={env.name} className="border-t border-[var(--line-soft)]">
                  <td className="px-4 py-3 font-mono text-xs">{env.name}</td>
                  <td className="px-4 py-3">{env.appUrl}</td>
                  <td className="px-4 py-3">{env.purpose}</td>
                  <td className="px-4 py-3">{env.secrets}</td>
                  <td className="px-4 py-3"><StatusBadge value={env.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
