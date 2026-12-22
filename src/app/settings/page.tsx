"use client";
import { useState } from "react";
import { account } from "@/components/account";
import { UserPlus, ShieldCheck, Settings2 } from "lucide-react";
import { Heading, Connection } from "@/components/ui";
import { Commit, Sheet, Toggle } from "@/components/management";
import { usePortal } from "@/components/portal-shell";
import { roles, type Role, type Member } from "@/lib/policy";
const tabs = [
  "Team members",
  "Roles & permissions",
  "Execution policies",
  "Reporting & retention",
];
function status(m: Member) {
  return m.disabled
    ? "Disabled"
    : m.joined
      ? "Active"
      : (m.invitedUntil || 0) > Date.now()
        ? "Invited"
        : "Expired";
}
function EditMember({
  member,
  close,
  saved,
}: {
  member?: Member;
  close: () => void;
  saved: () => void;
}) {
  const { config, user, refresh } = usePortal();
  const [role, choose] = useState<Role>(member?.role || "Viewer"),
    [disabled, disable] = useState(!!member?.disabled),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  async function run(action: string, fields: object = {}) {
    if (busy) return;
    if (
      member &&
      ["remove", "revoke", "edit"].includes(action) &&
      !window.confirm(
        (action === "edit"
          ? "Save access changes for"
          : action === "remove"
            ? "Remove access for"
            : "Revoke sessions and links for") +
          " " +
          member.email +
          "?",
      )
    )
      return;
    wait(true);
    try {
      await account(
        action,
        {
          revision: config.revision,
          id: member?.id,
          role,
          disabled,
          ...fields,
        },
        user.id,
      );
      await refresh();
      saved();
    } catch (e) {
      await refresh();
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Sheet title={member ? "Manage member" : "Invite member"} close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            member ? "edit" : "invite",
            Object.fromEntries(new FormData(e.currentTarget)),
          );
        }}
      >
        {member ? (
          <>
            <h3>{member.name}</h3>
            <p>
              {member.email} · {status(member)}
            </p>
          </>
        ) : (
          <>
            <label>
              Full name
              <input name="name" maxLength={100} />
            </label>
            <label>
              Email
              <input name="email" type="email" required />
            </label>
            <p>We will send a one-time activation link valid for 24 hours.</p>
          </>
        )}
        <label>
          Role
          <select value={role} onChange={(e) => choose(e.target.value as Role)}>
            {roles.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        {member && (
          <label>
            <input
              type="checkbox"
              checked={disabled}
              onChange={(e) => disable(e.target.checked)}
            />{" "}
            Disable access
          </label>
        )}
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {member ? "Save changes" : "Send invitation"}
        </button>
      </form>
      {member && (
        <>
          {!member.disabled && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => run(member.joined ? "send-reset" : "resend")}
            >
              {member.joined ? "Send password reset" : "Resend invitation"}
            </button>
          )}
          {member.joined && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => run("revoke")}
            >
              Revoke sessions
            </button>
          )}
          <button
            className="secondary"
            disabled={busy}
            onClick={() => run("remove")}
          >
            {member.joined ? "Remove member" : "Revoke invitation"}
          </button>
        </>
      )}
    </Sheet>
  );
}
function Policies({ reporting }: { reporting: boolean }) {
  const { config } = usePortal();
  const [max, set] = useState(config.max),
    [days, keep] = useState(config.days),
    [confirm, ask] = useState(false),
    [msg, notify] = useState("");
  return (
    <>
      <div className="ws-split">
        {reporting ? (
          <>
            <section className="panel pad stack">
              <h2>Data retention</h2>
              <p>
                History is removed on access. Shortening this window also
                affects existing executions. Hosted files may expire earlier and
                are inaccessible after their run expires.
              </p>
              <Commit
                change={{ kind: "retention", days }}
                disabled={days === config.days}
                label="Save retention"
                done={() => notify("Retention saved.")}
              >
                <label>
                  Retention in days
                  <select
                    value={days}
                    onChange={(e) => {
                      keep(+e.target.value);
                      notify("");
                    }}
                  >
                    {Array.from({ length: 10 }, (_, i) => (
                      <option key={i}>{i + 1}</option>
                    ))}
                  </select>
                </label>
                {days < config.days && (
                  <label className="ws-check">
                    <input required type="checkbox" />I understand older history
                    will be permanently removed.
                  </label>
                )}
              </Commit>
            </section>
            <section className="panel pad stack">
              <h2>
                <ShieldCheck />
                Allure reporting
              </h2>
              <p>
                Automatic for passed and failed executions. Only authenticated
                team members can open or download available reports.
              </p>
              <p>
                Report generation cannot change a test outcome. Oversized
                reports remain on the runner.
              </p>
            </section>
          </>
        ) : (
          <>
            <section className="panel pad stack">
              <h2>Parallel workers</h2>
              <p>
                The lower of the environment and workspace limits applies to
                each new execution.
              </p>
              <Commit
                change={{ kind: "policies", paused: config.paused, max }}
                label="Save limit"
                disabled={max === config.max}
                done={() => notify("Worker limit saved.")}
              >
                <label>
                  Maximum workers
                  <select
                    value={max}
                    onChange={(e) => {
                      set(+e.target.value);
                      notify("");
                    }}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              </Commit>
            </section>
            <section className="panel pad stack">
              <h2>Global execution pause</h2>
              <p>
                Block new submissions across all environments. Already queued
                and running jobs can finish.
              </p>
              <div className="row">
                Pause new runs
                <Toggle
                  name="Pause new runs"
                  on={config.paused}
                  click={() => ask(true)}
                />
              </div>
            </section>
            {confirm && (
              <Sheet title="Global execution policy" close={() => ask(false)}>
                <Commit
                  label={
                    config.paused ? "Resume executions" : "Pause executions"
                  }
                  change={{
                    kind: "policies",
                    paused: !config.paused,
                    max: config.max,
                  }}
                  done={() => {
                    ask(false);
                    notify("Execution policy updated.");
                  }}
                >
                  <p>This applies to the whole workspace.</p>
                </Commit>
              </Sheet>
            )}
          </>
        )}
      </div>
      <p role="status">{msg}</p>
    </>
  );
}
export default function Settings() {
  const { connected, role, config, personalize } = usePortal();
  const [tab, select] = useState(0),
    [editor, edit] = useState<string | null>(null),
    [message, set] = useState("");
  const [query, search] = useState(""),
    [filter, byRole] = useState(""),
    [state, byState] = useState("");
  const filtered = config.members.filter(
    (m) =>
      (!filter || m.role === filter) &&
      (!state || status(m) === state) &&
      (m.name + " " + m.email)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const member = config.members.find((m) => m.id === editor);
  return (
    <>
      <div className="row">
        <Heading
          title="Settings"
          description="Manage team access and shared execution policies."
        />
        {connected && role === "Team Admin" && tab === 0 && (
          <button className="primary" onClick={() => edit("new")}>
            <UserPlus />
            Invite member
          </button>
        )}
      </div>
      {!connected ? (
        <Connection description="Connect with your administrator credential to manage the workspace." />
      ) : role !== "Team Admin" ? (
        <section className="panel pad stack">
          <h2>Team Admin access required</h2>
          <p>Signed in as {role}. Contact a team administrator for access.</p>
          <div>
            <button className="secondary" onClick={() => personalize(true)}>
              Personal preferences
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className="tabs">
            {tabs.map((t, i) => (
              <button
                key={t}
                aria-pressed={tab === i}
                onClick={() => {
                  select(i);
                  set("");
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === 0 ? (
            <section className="panel pad stack">
              <h2>Team members · {config.members.length}</h2>
              <div className="row">
                <label>
                  Find a member
                  <input
                    type="search"
                    placeholder="Name or email"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <label>
                  Role
                  <select
                    value={filter}
                    onChange={(e) => byRole(e.target.value)}
                  >
                    <option value="">All roles</option>
                    {roles.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Status
                  <select
                    value={state}
                    onChange={(e) => byState(e.target.value)}
                  >
                    <option value="">All statuses</option>
                    {["Active", "Invited", "Expired", "Disabled"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              </div>
              <p role="status">{message}</p>
              {filtered.length === 0 ? (
                <p>No matching members.</p>
              ) : (
                <div className="scroll ws-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th>Role</th>
                        <th>Status</th>
                        <th>Last sign-in</th>
                        <th>Access</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((m) => (
                        <tr key={m.id}>
                          <td>
                            <div className="ws-id">
                              <span className="tile">
                                {m.name.slice(0, 2).toUpperCase()}
                              </span>
                              <div>
                                <b>{m.name}</b>
                                <small>{m.email}</small>
                              </div>
                            </div>
                          </td>
                          <td data-label="Role">
                            {m.role}
                            {m.legacySuiteAccess && (
                              <small>Existing suite access</small>
                            )}
                          </td>
                          <td data-label="Status">
                            <span
                              className={
                                "badge " +
                                (m.disabled
                                  ? "INTERRUPTED"
                                  : m.joined
                                    ? "PASSED"
                                    : "")
                              }
                            >
                              {status(m)}
                            </span>
                          </td>
                          <td data-label="Last sign-in">
                            {m.lastLogin
                              ? new Date(m.lastLogin).toLocaleString()
                              : "Never"}
                          </td>
                          <td>
                            <button
                              className="secondary"
                              onClick={() => edit(m.id)}
                            >
                              <Settings2 />
                              Manage
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {editor && (editor === "new" || member) && (
                <EditMember
                  member={member}
                  close={() => edit(null)}
                  saved={() => {
                    edit(null);
                    set("Member access updated.");
                  }}
                />
              )}
            </section>
          ) : tab === 1 ? (
            <section className="panel pad">
              <h2>Role access</h2>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Permission</th>
                      {roles.map((r) => (
                        <th key={r}>{r}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      "View results and reports",
                      "Run and rerun tests",
                      "Manage suites and request sync",
                      "Manage environments",
                      "Manage runners",
                      "Manage members and policies",
                    ].map((s, i) => (
                      <tr key={s}>
                        <td>{s}</td>
                        {roles.map((r, j) => (
                          <td key={r}>
                            {j <= [4, 3, 1, 1, 1, 0][i] ? "Yes" : "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <Policies key={tab + "-" + config.revision} reporting={tab === 3} />
          )}
        </>
      )}
    </>
  );
}
