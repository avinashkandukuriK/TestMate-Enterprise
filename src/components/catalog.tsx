"use client";
import { useState } from "react";
import Link from "@/components/project-link";
import { Layers, Server, Search, RefreshCw, Play } from "lucide-react";
import { usePortal, type Run } from "./portal-shell";
import { stats, Badge, Pages } from "./metrics";
import { Heading, Connection } from "./ui";
import { profiles, suites, projects } from "@/lib/portal-data";
import {
  active,
  kind,
  choices,
  limit,
  tagOf,
  suiteAvailable,
  githubBlocked,
  browsers,
  type Profile,
} from "@/lib/policy";
import { environments, type TestEnvironment } from "@/lib/execution-contract";
import { Counts, Toggle, Sheet, Recent, Commit } from "./management";

function Last({ list }: { list: Run[] }) {
  const { date } = usePortal(),
    last = list[0];
  return last ? (
    <>
      <Badge status={last.status} />
      <small>{date(last.created_at)}</small>
    </>
  ) : (
    <small>No recent runs</small>
  );
}
export function Suites() {
  const { config, runs, connected, launch, workspaceDefaults, date } =
    usePortal();
  const [query, search] = useState(""),
    [type, filter] = useState("All types"),
    [tab, select] = useState("All suites"),
    [view, show] = useState(""),
    [tag, pick] = useState(""),
    [message, set] = useState("");
  const [testQuery, find] = useState("");
  if (!connected)
    return (
      <>
        <h1>Test suites</h1>
        <Connection description="Connect to view your test inventory and execution history." />
      </>
    );
  const data = suites
    .filter(
      (s) =>
        s.tag !== "@web" &&
        (!config.scoped ||
          config.inventory.some((t) => t.tags.includes(s.tag))),
    )
    .map((s) => ({
      ...s,
      on: suiteAvailable(config, s.tag),
      type: kind(s.tag),
      tests: config.inventory.filter((t) => t.tags.includes(s.tag)),
      list: runs.filter((r) => tagOf(r.request.grep) === s.tag),
    }));
  const rows = data.filter(
    (s) =>
      (tab === "All suites" || s.on === (tab === "Enabled")) &&
      (type === "All types" || type === s.type) &&
      [s.name, s.tag, ...s.tests.map((t) => t.name)].some((t) =>
        t.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  const selected = data.find((s) => s.tag === tag);
  function done(msg: string) {
    set(msg);
    show("");
  }
  function run(s: (typeof data)[number]) {
    const env =
      environments.find(
        (e) =>
          e === workspaceDefaults.environment &&
          choices(config, e, s.tag).length,
      ) || environments.find((e) => choices(config, e, s.tag).length);
    if (!env) return done("No enabled environment supports this suite.");
    show("");
    launch({
      ...workspaceDefaults,
      environment: env,
      grep: s.tag,
      project: s.project,
      executionId: s.tag.slice(1) + "-" + env,
    });
  }
  function action(s: (typeof data)[number]) {
    return config.rights?.includes("run") && s.on ? (
      <button
        className="secondary"
        disabled={config.paused}
        aria-label={"Run " + s.name}
        onClick={() => run(s)}
      >
        <Play />
        Run
      </button>
    ) : (
      <button
        className="link"
        onClick={() => {
          pick(s.tag);
          show("detail");
        }}
      >
        Details
      </button>
    );
  }
  return (
    <>
      <div className="row">
        <Heading
          title="Test suites"
          description="Explore test coverage and configure a run."
        />
        {config.rights?.includes("suite") && (
          <button className="secondary" onClick={() => show("sync")}>
            <RefreshCw />
            Sync tests
          </button>
        )}
      </div>
      <Counts
        items={[
          ["Test suites", data.length],
          ["Enabled", data.filter((s) => s.on).length],
          ["Unique tests", config.synced ? config.inventory.length : "—"],
          [
            "Last run failed",
            data.filter((s) => s.list[0]?.status === "FAILED").length,
          ],
        ]}
      />
      <section className="panel pad">
        <div className="tools controls">
          <Search />
          <input
            type="search"
            aria-label="Search suites"
            placeholder="Search suites, tags or test names"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Suite type"
            value={type}
            onChange={(e) => filter(e.target.value)}
          >
            {["All types", "UI", "API", "Combined"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <button
            className="secondary"
            onClick={() => {
              search("");
              filter("All types");
              select("All suites");
            }}
          >
            Reset
          </button>
        </div>
        <div className="tabs">
          {["All suites", "Enabled", "Disabled"].map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => select(t)}>
              {t}
            </button>
          ))}
        </div>
        {!data.length && (
          <p>
            Connect a project runner and sync its inventory to see test suites.
          </p>
        )}
        <p role="status">{message}</p>
        <div className="scroll ws-table">
          <table>
            <thead>
              <tr>
                {[
                  "Suite",
                  "Type",
                  "Tests",
                  "Latest execution",
                  "Pass rate",
                  "Enabled",
                  "Action",
                ].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.tag}>
                  <td>
                    <div className="ws-id">
                      <span className="tile">
                        <Layers />
                      </span>
                      <div>
                        <button
                          className="jump"
                          onClick={() => {
                            pick(s.tag);
                            find("");
                            show("detail");
                          }}
                        >
                          {s.name}
                        </button>
                        <small>{s.tag}</small>
                      </div>
                    </div>
                  </td>
                  <td data-label="Type">{s.type}</td>
                  <td data-label="Tests">
                    {config.synced ? s.tests.length : "—"}
                  </td>
                  <td data-label="Latest">
                    <Last list={s.list} />
                  </td>
                  <td data-label="Pass rate">{stats(s.list).rate}</td>
                  <td data-label="Enabled">
                    {config.rights?.includes("suite") ? (
                      <Toggle
                        name={s.name}
                        on={s.on}
                        click={() => {
                          pick(s.tag);
                          show("switch");
                        }}
                      />
                    ) : s.on ? (
                      "Yes"
                    ) : (
                      "No"
                    )}
                  </td>
                  <td>{action(s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <p className="pad">No matching suites.</p>}
        <p className="hint note">
          {config.syncRequested > config.synced
            ? "Waiting for a runner to synchronize."
            : config.synced
              ? "Inventory from " + config.source + " · " + date(config.synced)
              : "Start an updated runner to discover tests."}{" "}
          Test counts may overlap across tags. Disabling a suite blocks its
          direct launch only.
        </p>
      </section>
      {view === "sync" && (
        <Sheet title="Sync test inventory" close={() => show("")}>
          <p>
            The next connected agent will list the tests in its checkout. This
            does not run tests.
          </p>
          <Commit
            change={{ kind: "sync" }}
            label="Request sync"
            done={() => done("Sync requested.")}
          />
        </Sheet>
      )}
      {selected && view === "switch" && (
        <Sheet title={selected.name} close={() => show("")}>
          <p>
            Existing runs and results are preserved. Tests with other tags may
            still run in other suites.
          </p>
          <Commit
            change={{ kind: "suite", tag, enabled: !selected.on }}
            label={selected.on ? "Disable suite" : "Enable suite"}
            done={() => done("Suite updated.")}
          />
        </Sheet>
      )}
      {selected && view === "detail" && (
        <Sheet title={selected.name} close={() => show("")}>
          <p>{selected.description}</p>
          <small>
            {selected.tag} · {selected.type}
          </small>
          {selected.on && config.rights?.includes("run") && action(selected)}
          <h3>Test cases</h3>
          {config.synced ? (
            <>
              <input
                type="search"
                placeholder="Find a test case"
                aria-label="Find a test case"
                value={testQuery}
                onChange={(e) => find(e.target.value)}
              />
              <Pages
                key={testQuery}
                items={selected.tests.filter((t) =>
                  t.name.toLowerCase().includes(testQuery.toLowerCase()),
                )}
                noun="tests"
                initial={5}
              >
                {(items) => (
                  <>
                    {items.map((t, i) => (
                      <div className="ws-record" key={i}>
                        {t.name}
                        <small>{t.projects.join(", ")}</small>
                      </div>
                    ))}
                  </>
                )}
              </Pages>
            </>
          ) : (
            <p>Waiting for the first runner sync.</p>
          )}
          <Recent list={selected.list} />
          <Link
            href={"/executions?suite=" + encodeURIComponent(tag)}
            className="jump"
          >
            View execution history →
          </Link>
        </Sheet>
      )}
    </>
  );
}

function EnvironmentEditor({
  env,
  mode,
  close,
  done,
}: {
  env: TestEnvironment;
  mode: string;
  close: () => void;
  done: () => void;
}) {
  const { config } = usePortal();
  const old = config.profiles[env];
  const [profile, update] = useState<Profile>(
    mode === "switch"
      ? { ...old, enabled: !old.enabled, maintenance: false }
      : old,
  );
  const [chosen, set] = useState<TestEnvironment>(
    mode === "default" ? env : config.defaultEnv,
  );
  const alternatives = environments.filter(
    (e) => e !== env && active(config.profiles[e]),
  );
  const replacement = !active(profile) && env === config.defaultEnv;
  const next = replacement
    ? chosen === env
      ? alternatives[0]
      : chosen
    : chosen;
  return (
    <Sheet title={env.toUpperCase() + " environment"} close={close}>
      <Commit
        change={{ kind: "environment", env, profile, defaultEnv: next }}
        done={done}
        disabled={!next}
        label={
          mode === "default"
            ? "Set default"
            : mode === "switch"
              ? profile.enabled
                ? "Enable environment"
                : "Disable environment"
              : "Save changes"
        }
      >
        {mode === "edit" ? (
          <>
            <p>
              Leave URLs blank to use runner settings. Overrides must be
              approved in the runner allowlist. Keep credentials on the machine.
            </p>
            <label>
              Application URL
              <input
                type="url"
                placeholder="Runner default"
                value={profile.url}
                onChange={(e) => update({ ...profile, url: e.target.value })}
              />
            </label>
            <label>
              API base URL
              <input
                type="url"
                placeholder="Runner default"
                value={profile.api}
                onChange={(e) => update({ ...profile, api: e.target.value })}
              />
            </label>
            <div className="pair">
              <label>
                Allowed tests
                <select
                  value={profile.mode}
                  onChange={(e) =>
                    update({
                      ...profile,
                      mode: e.target.value as Profile["mode"],
                    })
                  }
                >
                  {["Both", "UI", "API"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                Maximum workers
                <select
                  value={profile.max}
                  onChange={(e) => update({ ...profile, max: +e.target.value })}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            </div>
            <small>Workspace limit · {config.max}</small>
            <label className="ws-check">
              <input
                type="checkbox"
                checked={!!profile.localOnly}
                onChange={(e) =>
                  update({ ...profile, localOnly: e.target.checked })
                }
              />
              Local only
            </label>
            <small>
              Choose this for an internal application. GitHub cannot reach it,
              and a public repository shows its addresses to others.
            </small>
            {profile.mode !== "API" && (
              <>
                <h3>Allowed browsers</h3>
                <div className="pair">
                  {browsers.map((b) => (
                    <label className="ws-check" key={b}>
                      <input
                        type="checkbox"
                        checked={profile.browsers.includes(b)}
                        onChange={(e) =>
                          update({
                            ...profile,
                            browsers: e.target.checked
                              ? [...profile.browsers, b]
                              : profile.browsers.filter((x) => x !== b),
                          })
                        }
                      />
                      {projects[b]}
                    </label>
                  ))}
                </div>
              </>
            )}
            {profile.enabled && (
              <label className="ws-check">
                <input
                  type="checkbox"
                  checked={profile.maintenance}
                  onChange={(e) =>
                    update({ ...profile, maintenance: e.target.checked })
                  }
                />
                Maintenance mode
              </label>
            )}
          </>
        ) : (
          <p>
            {mode === "default"
              ? "Use this environment for new runs unless a personal default is saved."
              : "This affects new submissions only. Existing jobs can finish."}
          </p>
        )}
        {replacement &&
          (next ? (
            <label>
              Replacement default
              <select
                value={next}
                onChange={(e) => set(e.target.value as TestEnvironment)}
              >
                {alternatives.map((e) => (
                  <option key={e} value={e}>
                    {e.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p role="alert">Enable another environment first.</p>
          ))}
      </Commit>
    </Sheet>
  );
}
export function Environments() {
  const { config, runs, connected, launch, defaults } = usePortal();
  const [view, open] = useState(""),
    [env, pick] = useState<TestEnvironment>("qa"),
    [message, set] = useState("");
  const admin = config.rights?.includes("environment");
  function show(e: TestEnvironment, v: string) {
    pick(e);
    open(v);
    set("");
  }
  return (
    <>
      <Heading
        title="Environments"
        description="Choose where tests can run. Availability reflects workspace policy, independent of application health."
      />
      {!connected ? (
        <Connection description="Connect to review your environments." />
      ) : (
        <>
          <div className="cards">
            {environments.map((e) => {
              const p = config.profiles[e],
                list = runs.filter((r) => r.request.environment === e);
              return (
                <section key={e} className="panel pad stack">
                  <div className="row">
                    <span className="tile">
                      <Server />
                    </span>
                    <div className="tools">
                      <span className={"badge " + (active(p) ? "PASSED" : "")}>
                        {!p.enabled
                          ? "Disabled"
                          : p.maintenance
                            ? "Maintenance"
                            : "Enabled"}
                      </span>
                      {admin && (
                        <Toggle
                          name={e.toUpperCase()}
                          on={p.enabled}
                          click={() => show(e, "switch")}
                        />
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="tools">
                      <h2>
                        {e.toUpperCase()} · {profiles[e]}
                      </h2>
                      {config.defaultEnv === e && (
                        <span className="badge RUNNING">Default</span>
                      )}
                    </div>
                    <small>{p.url || "Application URL from runner"}</small>
                    <small>{p.api || "API URL from runner"}</small>
                  </div>
                  <div>
                    <div className="row ws-record">
                      Test types<b>{p.mode === "Both" ? "UI + API" : p.mode}</b>
                    </div>
                    <div className="row ws-record">
                      Worker limit<b>{limit(config, e)}</b>
                    </div>
                    {config.github && (
                      <div className="row ws-record">
                        Runs on
                        <b>
                          {githubBlocked(config, e)
                            ? "Local only"
                            : "GitHub or Local"}
                        </b>
                      </div>
                    )}
                    <div className="row ws-record">
                      Latest run
                      <div>
                        <Last list={list} />
                      </div>
                    </div>
                    <div className="row ws-record">
                      Pass rate<b>{stats(list).rate}</b>
                    </div>
                  </div>
                  <div className="row">
                    <Link className="jump" href={"/executions?env=" + e}>
                      History ({list.length})
                    </Link>
                    {admin && active(p) && e !== config.defaultEnv && (
                      <button
                        className="link"
                        onClick={() => show(e, "default")}
                      >
                        Set default
                      </button>
                    )}
                  </div>
                  <div className="tools">
                    {admin && (
                      <button
                        className="secondary"
                        onClick={() => show(e, "edit")}
                      >
                        Edit
                      </button>
                    )}
                    {config.rights?.includes("run") && active(p) && (
                      <button
                        disabled={config.paused}
                        className="primary"
                        onClick={() =>
                          launch({
                            ...defaults,
                            environment: e,
                            executionId: defaults.grep.slice(1) + "-" + e,
                          })
                        }
                      >
                        Run on {e.toUpperCase()}
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
          <p role="status">{message}</p>
          {admin && view && (
            <EnvironmentEditor
              env={env}
              mode={view}
              close={() => open("")}
              done={() => {
                open("");
                set("Environment updated.");
              }}
            />
          )}
        </>
      )}
    </>
  );
}
