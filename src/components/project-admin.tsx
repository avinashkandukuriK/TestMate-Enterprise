"use client";
import { useState } from "react";
import Link from "next/link";
import { Plus, KeyRound, Settings2, ArrowRight } from "lucide-react";
import { usePortal } from "./portal-shell";
import { Sheet } from "./management";
import { CopyText } from "./ui";
import {
  states,
  actions,
  grants,
  projectRoles,
  projectUrl,
  defaultRules,
  type Summary,
  type Rule,
  type Grant,
} from "@/lib/portfolio";
import { environments } from "@/lib/execution-contract";
import type { Member } from "@/lib/policy";
const assignment = (p: Summary, m: Member) =>
  m.role === "Team Admin"
    ? m.role
    : (p.assignments[m.id] ?? (p.key === "main" ? m.role : ""));
export function ProjectsPanel() {
  const { directory } = usePortal();
  const [editor, edit] = useState<string>(),
    [query, search] = useState(""),
    [status, filter] = useState(""),
    [runner, key] = useState<Summary>();
  const rows = directory.projects.filter(
    (p) =>
      (!status || status === p.status) &&
      (p.name + " " + p.key).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <div className="stack">
      <div className="row">
        <div className="tools">
          <input
            aria-label="Search projects"
            type="search"
            placeholder="Find a project"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Project status filter"
            value={status}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All statuses</option>
            {states.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <button className="primary" onClick={() => edit("")}>
          <Plus />
          New project
        </button>
      </div>
      {!rows.length && <p>No matching projects.</p>}
      {rows.map((p) => (
        <section className="panel pad stack" key={p.key}>
          <div className="row">
            <div>
              <small>
                {p.key.toUpperCase()} · {p.status}
              </small>
              <h2>{p.name}</h2>
              <p>
                {p.repository || "Repository pending"} · {p.branch}
              </p>
            </div>
            <button className="secondary" onClick={() => edit(p.key)}>
              <Settings2 />
              Manage
            </button>
          </div>
          <div className="row">
            <span>
              {
                directory.members.filter((m) => !m.disabled && assignment(p, m))
                  .length
              }{" "}
              members · {p.environments.length}{" "}
              {p.environments.length === 1 ? "environment" : "environments"} ·{" "}
              {p.registered ? "Credential configured" : "Runner setup required"}
            </span>
            {p.status === "Active" && (
              <div className="tools">
                <button className="secondary" onClick={() => key(p)}>
                  <KeyRound />
                  Runner setup
                </button>
                <Link className="primary" href={projectUrl(p.key)}>
                  Open project
                  <ArrowRight />
                </Link>
              </div>
            )}
          </div>
        </section>
      ))}
      {editor !== undefined && (
        <ProjectEditor
          item={directory.projects.find((p) => p.key === editor)}
          close={() => edit(undefined)}
        />
      )}
      {runner && <RunnerSetup item={runner} close={() => key(undefined)} />}
    </div>
  );
}
function RunnerSetup({ item, close }: { item: Summary; close: () => void }) {
  const { adminChange } = usePortal();
  const [token, set] = useState(""),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  async function generate() {
    if (
      item.registered &&
      !confirm(
        "Replace the current runner credential for " +
          item.name +
          "? Existing runners will lose access immediately. Wait until current jobs finish.",
      )
    )
      return;
    wait(true);
    try {
      set(
        (await adminChange({ kind: "runner-key", key: item.key })).credential,
      );
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Sheet title={"Runner setup · " + item.name} close={close}>
      <p>
        Use the updated TestMate runner in the checkout for {item.repository} on
        branch {item.branch}. The portal does not clone the repository.
      </p>
      <p>
        Save these values in the checkout’s private .env.runner file. Never
        commit the credential. Use a separate checkout for each project.
      </p>
      <code>TESTMATE_PROJECT_ID={item.key}</code>
      {token ? (
        <>
          <p>Copy this now. The secret will only appear once.</p>
          <CopyText
            label="Copy runner configuration"
            text={
              "TESTMATE_URL=" +
              location.origin +
              "\nTESTMATE_PROJECT_ID=" +
              item.key +
              "\nTESTMATE_RUNNER_TOKEN=" +
              token
            }
          />
          <textarea aria-label="Runner credential" readOnly value={token} />
        </>
      ) : (
        <button className="primary" disabled={busy} onClick={generate}>
          {item.registered ? "Rotate credential" : "Generate credential"}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <p>
        Start the agent with <code>npm run agent</code>. Check Runners for
        availability and Test Suites for discovered tests.
      </p>
    </Sheet>
  );
}
const steps = [
  "Details",
  "Repository",
  "Environments",
  "Team",
  "Execution",
  "Review",
];
function ProjectEditor({ item, close }: { item?: Summary; close: () => void }) {
  const { directory, adminChange, user } = usePortal();
  const [step, go] = useState(0),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const [form, set] = useState({
    key: item?.key || "",
    name: item?.name || "",
    description: item?.description || "",
    owner: item?.owner ?? user.id,
    repository: item?.repository || "",
    branch: item?.branch || "main",
    environments: item?.environments || ["qa"],
    assignments: item?.assignments || ({} as Record<string, string>),
    max: item?.max ?? directory.limits.max,
    days: item?.days ?? directory.limits.days,
    status: String(item?.status || "Active"),
  });
  function field(
    k: "name" | "key" | "description" | "repository" | "branch",
    label: string,
  ) {
    return (
      <label>
        {label}
        <input
          disabled={k === "key" && !!item}
          value={form[k]}
          onChange={(e) =>
            set({
              ...form,
              [k]: k === "key" ? e.target.value.toLowerCase() : e.target.value,
            })
          }
        />
      </label>
    );
  }
  function leave() {
    if (confirm("Discard unsaved project changes?")) close();
  }
  async function save(draft = false) {
    if (
      item &&
      form.days < item.days &&
      !confirm("Shortening retention expires older history. Continue?")
    )
      return;
    if (
      item &&
      form.status !== item.status &&
      !confirm(
        "Change " +
          item.name +
          " to " +
          form.status +
          "? Inactive projects cannot accept new runs or claims.",
      )
    )
      return;
    wait(true);
    warn("");
    try {
      await adminChange({
        ...form,
        status: draft ? "Draft" : form.status,
        kind: "project",
        create: !item,
      });
      close();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Sheet title={item ? "Manage " + item.name : "New project"} close={leave}>
      <div className="tabs">
        {steps.map((s, i) => (
          <button key={s} aria-pressed={i === step} onClick={() => go(i)}>
            {s}
          </button>
        ))}
      </div>
      <small>
        Step {step + 1} of {steps.length}
      </small>
      {step === 0 ? (
        <>
          {field("name", "Project name")}
          {field("key", "Project key")}
          <small>
            Permanent key for URLs, execution IDs and runner routing. Use 2–24
            lowercase letters, digits or dashes.
          </small>
          {field("description", "Description")}
          <label>
            Owner
            <select
              value={form.owner}
              onChange={(e) => set({ ...form, owner: e.target.value })}
            >
              <option value="">Unassigned</option>
              {directory.members
                .filter((m) => !m.disabled)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name || m.email}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Project status
            <select
              value={form.status}
              onChange={(e) => set({ ...form, status: e.target.value })}
            >
              {states.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </>
      ) : step === 1 ? (
        <>
          {field("repository", "GitHub repository URL")}
          {field("branch", "Default branch")}
          <p>
            Playwright · The local runner executes the checked-out code. Keep
            this branch and checkout aligned.
          </p>
        </>
      ) : step === 2 ? (
        <>
          <h3>Enabled environments</h3>
          {environments.map((v) => (
            <label className="ws-check" key={v}>
              <input
                type="checkbox"
                checked={form.environments.includes(v)}
                onChange={(e) =>
                  set({
                    ...form,
                    environments: e.target.checked
                      ? [...form.environments, v]
                      : form.environments.filter((a) => a !== v),
                  })
                }
              />
              {v.toUpperCase()}
            </label>
          ))}
          <p>
            Use Environments inside the project for target URLs and browser
            restrictions.
          </p>
        </>
      ) : step === 3 ? (
        <>
          <p>
            Team Admins have access to every project. The owner must also have
            access.
          </p>
          {directory.members
            .filter((m) => m.role !== "Team Admin")
            .map((m) => (
              <label key={m.id}>
                {m.name || m.email}
                {m.disabled ? " (disabled)" : ""}
                <select
                  value={
                    form.assignments[m.id] ??
                    (item?.key === "main" ? "inherit" : "")
                  }
                  onChange={(e) => {
                    const assignments = { ...form.assignments };
                    if (e.target.value === "inherit") delete assignments[m.id];
                    else assignments[m.id] = e.target.value;
                    set({ ...form, assignments });
                  }}
                >
                  {item?.key === "main" && (
                    <option value="inherit">Use member role ({m.role})</option>
                  )}
                  <option value="">No access</option>
                  {directory.rules.map((r) => (
                    <option key={r.name}>{r.name}</option>
                  ))}
                </select>
              </label>
            ))}
        </>
      ) : step === 4 ? (
        <>
          <p>
            Local Playwright agent. Register a project credential under Runner
            setup after activation.
          </p>
          {(["max", "days"] as const).map((k) => (
            <label key={k}>
              {k === "max" ? "Worker limit" : "Retention in days"}
              <select
                value={form[k]}
                onChange={(e) => set({ ...form, [k]: Number(e.target.value) })}
              >
                {Array.from({ length: k === "max" ? 8 : 10 }, (_, i) => (
                  <option key={i}>{i + 1}</option>
                ))}
              </select>
              <small>Workspace ceiling · {directory.limits[k]}</small>
            </label>
          ))}
        </>
      ) : (
        <div className="scopeNote stack">
          <h2>
            {form.name} · {form.key}
          </h2>
          <p>
            {form.status} · {form.repository} · {form.branch}
          </p>
          <p>Environments · {form.environments.join(", ")}</p>
          <p>
            Up to {Math.min(form.max, directory.limits.max)} workers ·{" "}
            {Math.min(form.days, directory.limits.days)} days retention
          </p>
          {directory.members.map((m) => (
            <p key={m.id}>
              {m.name || m.email} ·{" "}
              {m.role === "Team Admin"
                ? m.role
                : (form.assignments[m.id] ??
                    (item?.key === "main" ? m.role : "")) ||
                  "No access"}
            </p>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
      <div className="row">
        {step > 0 && (
          <button className="secondary" onClick={() => go(step - 1)}>
            Back
          </button>
        )}
        {!item && (
          <button
            disabled={busy}
            className="secondary"
            onClick={() => save(true)}
          >
            Save draft
          </button>
        )}
        {step < 5 ? (
          <button className="primary" onClick={() => go(step + 1)}>
            Next
          </button>
        ) : (
          <button className="primary" disabled={busy} onClick={() => save()}>
            {item ? "Save project" : "Create project"}
          </button>
        )}
      </div>
    </Sheet>
  );
}
export function RoleMatrix() {
  const { directory, adminChange } = usePortal();
  const [rule, choose] = useState<Rule>(),
    [create, creating] = useState(false),
    [message, tell] = useState(""),
    [busy, wait] = useState(false);
  function edit(r: Rule, copy = false) {
    creating(copy);
    choose({ ...r, name: copy ? "" : r.name });
    tell("");
  }
  function count(name: string) {
    return directory.members.filter((m) =>
      directory.projects.some((p) => assignment(p, m) === name),
    ).length;
  }
  async function save(restore = false) {
    if (!rule) return;
    if (
      !create &&
      !confirm(
        "Update " +
          rule.name +
          " for " +
          count(rule.name) +
          " members across this workspace?",
      )
    )
      return;
    wait(true);
    try {
      await adminChange({ kind: "rule", ...rule, restore, create });
      choose(undefined);
      tell("Permissions saved.");
    } catch (e) {
      tell((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel pad stack">
      <div className="row">
        <h2>Roles & permissions</h2>
        <button
          className="primary"
          onClick={() => edit({ name: "", grants: [] }, true)}
        >
          Create role
        </button>
      </div>
      <p>
        All assigned roles can view project history. Only Team Admins manage
        workspace access, projects and role definitions.
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Permission</th>
              <th>Team Admin</th>
              {directory.rules.map((r) => (
                <th key={r.name}>
                  {r.name} ({count(r.name)})
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grants.map((g) => (
              <tr key={g}>
                <td>{actions[g]}</td>
                <td>Yes</td>
                {directory.rules.map((r) => (
                  <td key={r.name}>{r.grants.includes(g) ? "Yes" : "—"}</td>
                ))}
              </tr>
            ))}
            <tr>
              <td>Manage</td>
              <td>Locked</td>
              {directory.rules.map((r) => (
                <td key={r.name}>
                  <button
                    className="textlink"
                    aria-label={"Edit " + r.name}
                    onClick={() => edit(r)}
                  >
                    Edit
                  </button>{" "}
                  ·{" "}
                  <button
                    className="textlink"
                    aria-label={"Clone " + r.name}
                    onClick={() => edit(r, true)}
                  >
                    Clone
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {!rule && <p role="status">{message}</p>}
      {rule && (
        <Sheet
          title={create ? "Create project role" : "Edit " + rule.name}
          close={() => choose(undefined)}
        >
          {create ? (
            <label>
              Role name
              <input
                value={rule.name}
                onChange={(e) => choose({ ...rule, name: e.target.value })}
              />
            </label>
          ) : (
            <p>{count(rule.name)} members assigned</p>
          )}
          {grants.map((g: Grant) => (
            <label className="ws-check" key={g}>
              <input
                type="checkbox"
                checked={rule.grants.includes(g)}
                onChange={(e) =>
                  choose({
                    ...rule,
                    grants: e.target.checked
                      ? [...rule.grants, g]
                      : rule.grants.filter((k) => k !== g),
                  })
                }
              />
              {actions[g]}
            </label>
          ))}
          {message && <p role="alert">{message}</p>}
          {!create && projectRoles.includes(rule.name) && (
            <button
              disabled={busy}
              className="secondary"
              onClick={() =>
                choose(defaultRules().find((r) => r.name === rule.name))
              }
            >
              Restore defaults
            </button>
          )}
          <button className="primary" disabled={busy} onClick={() => save()}>
            Save permissions
          </button>
        </Sheet>
      )}
    </section>
  );
}
