"use client";
import { useState } from "react";
import Link from "next/link";
import { usePortal, type Run } from "./portal-shell";
import { stats, Badge, Select } from "./metrics";
import { Heading } from "./ui";
import { profiles, suites, projects } from "@/lib/portal-data";
import { environments } from "@/lib/execution-contract";
function Summary({ list, url }: { list: Run[]; url: string }) {
  const { connected, date } = usePortal();
  const last = list[0];
  return !connected ? (
    <p>Connect to see results.</p>
  ) : last ? (
    <>
      <div className="row">
        <Badge status={last.status} />
        <small>{date(last.created_at)}</small>
      </div>
      <p>
        {list.length} runs · {stats(list).rate} test pass rate
      </p>
      <Link href={"/executions?" + url} className="jump">
        View history →
      </Link>
    </>
  ) : (
    <p>No recent executions</p>
  );
}
export function Suites() {
  const { runs, launch, defaults } = usePortal();
  const [q, set] = useState(""),
    [type, change] = useState("");
  const kind = (tag: string) =>
    tag === "@api"
      ? "API"
      : ["@ui", "@reference", "@web"].includes(tag)
        ? "UI"
        : "Combined";
  const list = suites.filter(
    (s) =>
      (!type || kind(s.tag) === type) &&
      (s.name + " " + s.tag).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <Heading
        title="Test suites"
        description="Choose a suite and review its configuration before starting a run."
      />
      <div className="tools controls">
        <input
          type="search"
          aria-label="Search suites"
          placeholder="Search suites or tags"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <Select
          label="Test type"
          value={type}
          change={change}
          options={[
            ["", "All types"],
            ["UI", "UI"],
            ["API", "API"],
            ["Combined", "Combined"],
          ]}
        />
      </div>
      {!list.length && <p>No matching suites.</p>}
      <div className="cards">
        {list.map((s) => (
          <section className="panel pad stack" key={s.tag}>
            <small>
              {s.tag} · {kind(s.tag)}
            </small>
            <h2>{s.name}</h2>
            <p>{s.description}</p>
            <small>Default project · {projects[s.project]}</small>
            <Summary
              list={runs.filter((r) => r.request.grep === s.tag)}
              url={"suite=" + encodeURIComponent(s.tag)}
            />
            <button
              className="secondary"
              onClick={() =>
                launch({
                  ...defaults,
                  grep: s.tag,
                  project: s.project,
                  executionId: s.tag.slice(1) + "-" + defaults.environment,
                })
              }
            >
              Run {s.name}
            </button>
          </section>
        ))}
      </div>
    </>
  );
}
export function Environments() {
  const { runs, launch, defaults, save } = usePortal();
  const [message, set] = useState("");
  return (
    <>
      <Heading
        title="Environments"
        description="The runner reads target URLs and credentials from its own machine. Verify each profile before submitting tests."
      />
      <div className="cards">
        {environments.map((env) => (
          <section className="panel pad stack" key={env}>
            <div className="row">
              <h2>
                {env.toUpperCase()} · {profiles[env]}
              </h2>
              {env === defaults.environment && <Badge status="Default" />}
            </div>
            <code>environments/.env.{env}</code>
            <Summary
              list={runs.filter((r) => r.request.environment === env)}
              url={"env=" + env}
            />
            <div className="tools">
              <button
                className="primary"
                onClick={() =>
                  launch({
                    ...defaults,
                    environment: env,
                    executionId: defaults.grep.slice(1) + "-" + env,
                  })
                }
              >
                Run on {env.toUpperCase()}
              </button>
              {env !== defaults.environment && (
                <button
                  className="secondary"
                  onClick={() => {
                    try {
                      save({ ...defaults, environment: env });
                      set("Saved " + env.toUpperCase() + " as default.");
                    } catch {
                      set("Could not save preferences.");
                    }
                  }}
                >
                  Set default
                </button>
              )}
            </div>
          </section>
        ))}
      </div>
      <p role="status">{message}</p>
    </>
  );
}
