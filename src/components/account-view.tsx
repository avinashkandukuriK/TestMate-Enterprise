"use client";
import { useState } from "react";
import Link from "next/link";
import { usePortal } from "./portal-shell";
import { Profile } from "./account";
import { Preferences } from "./preferences";
import { Commit } from "./management";
import { actions, projectUrl } from "@/lib/portfolio";

export function AccountView() {
  const { user, directory, adminChange, project, date } = usePortal();
  const [tab, choose] = useState("Profile"),
    [message, tell] = useState("");
  return (
    <section className="stack accountView">
      <div>
        <h1>My account</h1>
        <p>
          {user.name} · {user.email}
        </p>
      </div>
      <div className="tabs">
        {["Profile", "Security", "Preferences", "My access"].map((v) => (
          <button key={v} aria-pressed={tab === v} onClick={() => choose(v)}>
            {v}
          </button>
        ))}
      </div>
      {tab === "Profile" ? (
        <Profile user={user} />
      ) : tab === "Security" ? (
        <>
          <Profile user={user} security />
          <section className="panel pad stack">
            <h2>Active sessions</h2>
            {directory.sessions.map((s, i) => (
              <div className="row" key={i}>
                <b>{s.current ? "This session" : "Other session"}</b>
                <small>
                  Last active {date(s.seen)} · Expires {date(s.expires)}
                </small>
              </div>
            ))}
            <button
              className="secondary"
              disabled={directory.sessions.length < 2}
              onClick={async () => {
                try {
                  await adminChange({ kind: "others" });
                  tell("Other sessions signed out.");
                } catch (e) {
                  tell((e as Error).message);
                }
              }}
            >
              Sign out other sessions
            </button>
            <p role="status">{message}</p>
          </section>
        </>
      ) : tab === "Preferences" ? (
        <>
          <p>
            {project
              ? "Run defaults apply to " + project.name + "."
              : "Open a project to configure its run defaults."}
          </p>
          <Preferences />
        </>
      ) : (
        <>
          <p>
            Choose a default or favorite project in{" "}
            <Link className="textlink" href="/projects">
              My projects
            </Link>
            .
          </p>
          {directory.projects.map((p) => (
            <section className="panel pad stack" key={p.key}>
              <div className="row">
                <h2>{p.name}</h2>
                <b>
                  {p.role} · {p.status}
                </b>
              </div>
              <p>View results{p.rights.map((g) => " · " + actions[g])}</p>
              {p.status === "Active" && (
                <Link href={projectUrl(p.key)} className="textlink">
                  Open project
                </Link>
              )}
            </section>
          ))}
        </>
      )}
    </section>
  );
}
export function ProjectSettings() {
  const { project, config, roleLabel, user, previewRole, directory } =
    usePortal();
  if (!project) return null;
  return (
    <div className="stack">
      <div className="row">
        <div>
          <h1>Settings</h1>
          <p>
            {project.name} · {roleLabel}
          </p>
        </div>
        {user.role === "Team Admin" && !previewRole && (
          <Link href="/admin" className="secondary">
            Workspace administration
          </Link>
        )}
      </div>
      <div className="ws-split">
        <section className="panel pad stack">
          <h2>Project details</h2>
          <p>{project.description}</p>
          <code>{project.repository}</code>
          <p>Branch · {project.branch}</p>
          <p>Project key · {project.key}</p>
          <p>Environments · {project.environments.join(", ")}</p>
        </section>
        <section className="panel pad stack">
          <h2>Your permissions</h2>
          <p>View results</p>
          {config.rights?.map((g) => (
            <p key={g}>{actions[g]}</p>
          ))}
          {(previewRole || user.role !== "Team Admin") && (
            <small>
              Team Admin access required for workspace administration.
            </small>
          )}
        </section>
      </div>
      {config.rights?.includes("policy") && (
        <Limits key={project.key} project={project} limits={directory.limits} />
      )}
    </div>
  );
}
function Limits({
  project,
  limits,
}: {
  project: NonNullable<ReturnType<typeof usePortal>["project"]>;
  limits: ReturnType<typeof usePortal>["directory"]["limits"];
}) {
  const [max, set] = useState(Math.min(project.max, limits.max)),
    [days, keep] = useState(Math.min(project.days, limits.days)),
    [paused, pause] = useState(project.paused);
  const [message, tell] = useState("");
  function done() {
    tell("Project policy saved.");
  }
  return (
    <div className="ws-split">
      <section className="panel pad">
        <h2>Execution policy</h2>
        <Commit
          change={{ kind: "policies", max, paused }}
          done={done}
          label="Save execution policy"
        >
          <label>
            Worker limit
            <input
              type="number"
              required
              min={1}
              max={limits.max}
              value={max}
              onChange={(e) => set(+e.target.value)}
            />
          </label>
          <label className="ws-check">
            <input
              type="checkbox"
              checked={paused}
              onChange={(e) => pause(e.target.checked)}
            />
            Pause new runs
          </label>
        </Commit>
        <p role="status">{message}</p>
      </section>
      <section className="panel pad">
        <h2>Reporting & retention</h2>
        <Commit
          change={{ kind: "retention", days }}
          done={done}
          label="Save retention"
        >
          <label>
            Retention in days
            <input
              required
              type="number"
              min={1}
              max={limits.days}
              value={days}
              onChange={(e) => keep(+e.target.value)}
            />
          </label>
          {days < project.days && (
            <label className="ws-check">
              <input type="checkbox" required />I understand older history will
              expire.
            </label>
          )}
        </Commit>
      </section>
    </div>
  );
}
