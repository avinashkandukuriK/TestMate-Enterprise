import { PageHeader, Panel, StatusBadge } from "@/components/ui";
import { executionHistory } from "@/lib/portal-data";

export default function ExecutionsPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Runs"
        title="Executions"
        description="These examples show how completed runs will appear once a runner is connected."
      />

      <Panel title="Sample executions" description="No live execution history is available.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left text-sm">
            <thead className="bg-[var(--surface)] text-xs uppercase tracking-wide text-[var(--muted)]">
              <tr>
                <th className="px-4 py-3 font-semibold">Execution</th>
                <th className="px-4 py-3 font-semibold">Trigger</th>
                <th className="px-4 py-3 font-semibold">Env</th>
                <th className="px-4 py-3 font-semibold">Project</th>
                <th className="px-4 py-3 font-semibold">Suite</th>
                <th className="px-4 py-3 font-semibold">Tests</th>
                <th className="px-4 py-3 font-semibold">Duration</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Result</th>
              </tr>
            </thead>
            <tbody>
              {executionHistory.map((run) => (
                <tr key={run.id} className="border-t border-[var(--line-soft)]">
                  <td className="px-4 py-3 font-mono text-xs">{run.id}</td>
                  <td className="px-4 py-3">{run.trigger}</td>
                  <td className="px-4 py-3">{run.env}</td>
                  <td className="px-4 py-3">{run.project}</td>
                  <td className="px-4 py-3 font-mono text-xs">{run.suite}</td>
                  <td className="px-4 py-3">{run.tests}</td>
                  <td className="px-4 py-3">{run.duration}</td>
                  <td className="px-4 py-3"><StatusBadge value={run.status} /></td>
                  <td className="px-4 py-3"><StatusBadge value={run.result} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
