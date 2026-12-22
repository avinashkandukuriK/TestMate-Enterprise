import { Heading } from "@/components/ui";
import { RunHistory } from "@/components/run-history";
export default function Executions() {
  return (
    <>
      <Heading
        title="Executions"
        description="Review the latest 30 runs from the past 10 days."
      />
      <RunHistory />
    </>
  );
}
