"use client";
import { ArrowRight, Server } from "lucide-react";
import { useRouter } from "next/navigation";
import { Heading } from "@/components/ui";
import { usePortal } from "@/components/portal-shell";
import { profiles } from "@/lib/portal-data";
import { environments } from "@/lib/execution-contract";

export default function Environments() {
  const { prepare, draft, defaults } = usePortal();
  const router = useRouter();
  return (
    <>
      <Heading
        title="Environments"
        description="Choose a runner profile for your next test. The runner reads URLs and credentials from its own machine."
      />
      <div className="cards">
        {environments.map((env) => (
          <section className="panel card" key={env}>
            <div className="row">
              <span className="tile">
                <Server />
              </span>
              {env === defaults.environment && (
                <span className="badge PASSED">Default</span>
              )}
            </div>
            <h2>
              {env.toUpperCase()} · {profiles[env]}
            </h2>
            <p>
              <code>environments/.env.{env}</code>
            </p>
            <button
              className="link"
              onClick={() => {
                prepare({ ...draft, environment: env });
                router.push("/");
              }}
            >
              Use {env.toUpperCase()} <ArrowRight />
            </button>
          </section>
        ))}
      </div>
      <p className="hint note">
        Check the target URL on the runner before starting tests. If a profile
        file is missing, the framework uses its existing environment variables
        or demo defaults.
      </p>
    </>
  );
}
