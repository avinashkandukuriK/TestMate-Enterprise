"use client";
import { useState } from "react";
import { UserPlus, ShieldCheck, Settings2 } from "lucide-react";
import { Heading, Connection, CopyText } from "@/components/ui";
import { Commit, Sheet, Toggle } from "@/components/management";
import { usePortal } from "@/components/portal-shell";
import { roles, type Role, type Member } from "@/lib/policy";
const tabs = [
  "Team members",
  "Roles & permissions",
  "Execution policies",
  "Reporting & retention",
];
function EditMember({
  member,
  close,
  saved,
}: {
  member?: Member;
  close: () => void;
  saved: () => void;
}) {
  const [name, set] = useState(member?.name || ""),
    [email, address] = useState(member?.email || ""),
    [role, change] = useState<Role>(member?.role || "Viewer"),
    [disabled, disable] = useState(member?.disabled || false);
  const [action, choose] = useState("member"),
    [key, reveal] = useState("");
  return (
    <Sheet
      title={
        key ? "Private member key" : member ? "Manage member" : "Invite member"
      }
      close={close}
    >
      {key ? (
        <>
          <p>
            Share this key privately with {email}. It is shown once. They can
            use it in Connect. No email has been sent.
          </p>
          <CopyText text={key} label="Copy member key" />
          <button className="primary" onClick={saved}>
            Done
          </button>
        </>
      ) : action === "member" ? (
        <>
          <Commit
            change={{
              kind: "member",
              id: member?.id,
              name,
              email,
              role,
              disabled,
            }}
            label={member ? "Save changes" : "Create invitation"}
            done={(k) => (k ? reveal(k) : saved())}
          >
            <label>
              Full name
              <input
                required
                maxLength={100}
                value={name}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            <label>
              Email
              <input
                type="email"
                required
                disabled={!!member}
                value={email}
                onChange={(e) => address(e.target.value)}
              />
            </label>
            <label>
              Workspace role
              <select
                value={role}
                onChange={(e) => change(e.target.value as Role)}
              >
                {roles.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            {member ? (
              <label className="ws-check">
                <input
                  type="checkbox"
                  checked={disabled}
                  onChange={(e) => disable(e.target.checked)}
                />
                Disable access
              </label>
            ) : (
              <p className="hint">
                You will receive a private key to share directly. No email
                service is connected.
              </p>
            )}
          </Commit>
          {member && (
            <div className="tools">
              <button className="secondary" onClick={() => choose("rotate")}>
                Replace key
              </button>
              <button className="secondary" onClick={() => choose("remove")}>
                Remove member
              </button>
            </div>
          )}
        </>
      ) : (
        <Commit
          key={action}
          label={action === "remove" ? "Confirm removal" : "Replace key"}
          change={{ kind: action, id: member?.id }}
          done={(k) => (k ? reveal(k) : saved())}
        >
          <p>
            Revoke the current key for {member?.email}? Existing connections
            will lose access on the next authenticated request.
          </p>
        </Commit>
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
          <p>Connected as {role}. Contact a team administrator for access.</p>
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
              <p className="hint">
                This list shows individual memberships. Administrator and shared
                operator credentials are managed separately.
              </p>
              <p role="status">{message}</p>
              {config.members.length === 0 ? (
                <p>
                  Invite a member to give them a personal role and access key.
                </p>
              ) : (
                <div className="scroll ws-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th>Role</th>
                        <th>Status</th>
                        <th>Access</th>
                      </tr>
                    </thead>
                    <tbody>
                      {config.members.map((m) => (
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
                          <td data-label="Role">{m.role}</td>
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
                              {m.disabled
                                ? "Disabled"
                                : m.joined
                                  ? "Active"
                                  : "Invited"}
                            </span>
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
                            {j <= Math.max(0, 3 - i) ? "Yes" : "—"}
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
