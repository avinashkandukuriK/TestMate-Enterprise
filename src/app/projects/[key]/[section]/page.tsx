import Dashboard from "@/app/page";
import Executions from "@/app/executions/page";
import Suites from "@/app/test-suites/page";
import Environments from "@/app/environments/page";
import Runners from "@/app/runners/page";
import { notFound } from "next/navigation";
export default async function Project({
  params,
}: {
  params: Promise<{ key: string; section: string }>;
}) {
  switch ((await params).section) {
    case "dashboard":
      return <Dashboard />;
    case "executions":
      return <Executions />;
    case "test-suites":
      return <Suites />;
    case "environments":
      return <Environments />;
    case "runners":
      return <Runners />;
    case "settings":
    case "account":
      return null;
    default:
      notFound();
  }
}
