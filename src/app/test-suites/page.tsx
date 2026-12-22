"use client";
import { ArrowRight, Layers3 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Heading } from "@/components/ui";
import { usePortal } from "@/components/portal-shell";
import { projects, suites } from "@/lib/portal-data";

export default function Suites() {
  const { prepare, draft } = usePortal();
  const router = useRouter();
  return (
    <>
      <Heading
        title="Test suites"
        description="Choose a suite to configure on the dashboard. You can review it before starting a run."
      />
      <div className="cards">
        {suites.map((s) => (
          <section className="panel card" key={s.tag}>
            <div className="row">
              <span className="tile">
                <Layers3 />
              </span>
              <code>{s.tag}</code>
            </div>
            <h2>{s.name}</h2>
            <p>{s.description}</p>
            <small>Project · {projects[s.project]}</small>
            <button
              className="link"
              aria-label={"Configure " + s.name}
              onClick={() => {
                prepare({
                  ...draft,
                  executionId: s.tag.slice(1),
                  grep: s.tag,
                  project: s.project,
                });
                router.push("/");
              }}
            >
              Configure run <ArrowRight />
            </button>
          </section>
        ))}
      </div>
    </>
  );
}
