"use client";

import { PageHeader } from "@/components/ui";
import { RunHistory, useOperator } from "@/components/run-history";

export default function ExecutionsPage() {
  const operator = useOperator();
  return (
    <div>
      <PageHeader eyebrow="Runs" title="Executions"
        description="Connect with an operator token to review queued, running and completed tests." />
      <RunHistory operator={operator} />
    </div>
  );
}
