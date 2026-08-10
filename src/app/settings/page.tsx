import { PageHeader, Panel } from "@/components/ui";
import { settingsRows } from "@/lib/portal-data";

export default function SettingsPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Control Plane"
        title="Settings"
        description="These settings document the current operating contract between the Vercel portal and the Playwright framework runner."
      />

      <Panel title="Runtime Contract" description="Configuration shown here is intentionally explicit so backend work can build from it.">
        <div className="divide-y divide-[var(--line-soft)]">
          {settingsRows.map((item) => (
            <div key={item.label} className="grid grid-cols-1 gap-2 px-4 py-4 md:grid-cols-[220px_1fr]">
              <div>
                <div className="text-sm font-semibold">{item.label}</div>
                <div className="mt-1 font-mono text-xs text-[var(--teal)]">{item.value}</div>
              </div>
              <p className="text-sm leading-6 text-[var(--muted)]">{item.detail}</p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
