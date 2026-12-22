import { RunHistory } from "@/components/run-history";
export default function Dashboard() {
  return (
    <>
      <div className="heading">
        <h1>Dashboard</h1>
        <p>Quality overview across your test runs.</p>
      </div>
      <RunHistory compact />
    </>
  );
}
