"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useEffectEvent,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, PanelLeft, Play, Menu, X, LogOut } from "lucide-react";
import {
  initial,
  loadDefaults,
  navigation,
  preferenceKey,
} from "@/lib/portal-data";
import type { ExecutionRequest } from "@/lib/execution-contract";

import { standard, normalize, settle, type Role } from "@/lib/policy";
import { Gate, signOut, account } from "./account";
import type { Member } from "@/lib/policy";
import {
  Entry,
  Switcher,
  MyProjects,
  PreviewBanner,
  type Scope,
} from "./project-entry";
import { AccountView, ProjectSettings } from "./account-view";
import { projectUrl, type Directory } from "@/lib/portfolio";
import { Layers3, Settings2 } from "lucide-react";

import { UserRound } from "lucide-react";
import { Drawer } from "./drawer";
export type Agent = {
  name: string;
  os: string;
  seen: number;
  version?: string;
  projects: string[];
};
export type Run = {
  projectKey?: string;
  counts?: { total: number; passed: number; skipped: number };
  number: number;
  started: number | null;
  updated_at: number;
  runner: string | null;
  report: string | null;
  expires: number | null;
  remote: number | null;
  stage: string | null;
  note: string | null;
  id: string;
  status: string;
  created_at: number;
  duration_ms: number;
  request: ExecutionRequest;
  tests: {
    testId?: string;
    failureCategory?: string;
    flaky?: boolean;
    title: string;
    projectName: string;
    durationMs: number;
    retry: number;
    status: string;
  }[];
};
async function request(
  scope: Scope,
  action: string,
  accountId: string,
  body?: object,
) {
  const response = await fetch("/api/runs/" + action, {
    method: "POST",
    headers: {
      "X-TestMate-User": accountId,
      "X-TestMate-Project": scope.project!.key,
      "X-TestMate-Preview": scope.previewRole,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw Object.assign(
      new Error(data?.error || "Could not reach the queue. Try again."),
      { status: response.status },
    );
  return data;
}

function useWorkspace(user: Member, expire: () => void, scope: Scope) {
  const { project, directory, previewRole, setDirectory } = scope;
  const root = project ? "/projects/" + project.key : "";
  const prefs =
    user.id + (project && project.key !== "main" ? "." + project.key : "");
  const [roleLabel, label] = useState<string>(
    previewRole || project?.role || user.role,
  );
  function call(action: string, id: string, data?: object) {
    return request(scope, action, id, data);
  }
  async function reloadDirectory() {
    const next: Directory = await account(
      "portfolio",
      { kind: "directory" },
      user.id,
    );
    setDirectory(next);
    return next;
  }
  async function adminChange(body: object) {
    if (previewRole) throw Error("Preview is read-only.");
    try {
      const result = await account(
        "portfolio",
        { revision: directory.revision, ...body },
        user.id,
      );
      const d = await reloadDirectory();
      if (!project)
        configure({
          ...standard(),
          members: d.members,
          ...d.limits,
          revision: d.revision,
        });
      return { ...result, revision: d.revision };
    } catch (e) {
      if ((e as { status: number }).status === 401) expire();
      throw e;
    }
  }

  const router = useRouter();
  const path = usePathname().slice(root.length);
  const [drawer, setDrawer] = useState(false);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [now, setNow] = useState(0);
  const [offlineAfter, setOfflineAfter] = useState(75000);
  const [display, setDisplay] = useState({
    zone: "UTC",
    locale: "en-US",
    compact: false,
  });
  function date(ms: number) {
    return new Date(ms).toLocaleString(display.locale, {
      timeZone: display.zone,
      dateStyle: "medium",
      timeStyle: "short",
    });
  }
  const [config, configure] = useState(standard);
  const [role, setRole] = useState<Role>(user.role);
  const [personal, personalize] = useState(false);
  const [draft, setDraft] = useState(initial);
  const [hasPersonal, markPersonal] = useState(false);
  const [defaults, setDefaults] = useState(initial);
  const [runs, setRuns] = useState<Run[]>([]);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [queued, setQueued] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");

  const accountId = useRef(user.id);
  const version = useRef(0);
  const pending = useRef<{ key: string; id: string } | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const pref = JSON.parse(
          localStorage.getItem("tm.view" + user.id) || "null",
        );
        if (pref) {
          new Intl.DateTimeFormat(pref.locale, { timeZone: pref.zone });
          setDisplay(pref);
        }
      } catch {}
      setNow(Date.now());
      const saved = loadDefaults(prefs);
      try {
        markPersonal(!!localStorage.getItem(preferenceKey + prefs));
      } catch {}
      setDefaults(saved);
      setDraft(saved);
    }, 0);
    return () => clearTimeout(id);
  }, [user.id, prefs]);
  function save(values: ExecutionRequest) {
    const data = { ...values, executionId: values.grep.slice(1) };
    localStorage.setItem(preferenceKey + prefs, JSON.stringify(data));
    markPersonal(true);
    setDefaults(data);
    setDraft(data);
    setNotice("");
    setQueued("");
  }
  function prepare(values: ExecutionRequest) {
    setDraft(values);
    setNotice("");
    setQueued("");
  }
  function launch(values = defaults) {
    if (config.scoped && !config.inventory.length) {
      setError(
        "Connect the project runner and sync its tests before starting a run.",
      );
      return;
    }
    if (!config.rights?.includes("run") || config.paused) {
      setError(
        !config.rights?.includes("run")
          ? "Your role is view only."
          : "New executions are paused.",
      );
      return;
    }
    const fromDefaults = values === defaults;
    if (fromDefaults)
      values = {
        ...values,
        environment: hasPersonal ? defaults.environment : config.defaultEnv,
      };
    values = normalize(config, values);
    prepare(
      fromDefaults
        ? {
            ...values,
            executionId:
              values.grep.slice(1) +
              "-" +
              values.environment +
              "-" +
              crypto.randomUUID().slice(0, 6),
          }
        : values,
    );
    setDrawer(true);
  }
  function disconnect() {
    expire();
    accountId.current = "";
    version.current++;
    pending.current = null;
    setConnected(false);
    setRuns([]);
    setAgents([]);
    configure(standard());
    setRole("Developer");
    personalize(false);
    setDrawer(false);
    setDraft(defaults);
    setError("");
    setQueued("");
    setNotice("");
    setLoading(false);
  }
  async function refresh() {
    const value = accountId.current;
    if (!value) return false;
    const request = ++version.current;
    setLoading(true);
    try {
      if (!project) {
        const d = await reloadDirectory();
        if (request !== version.current) return false;
        configure({
          ...standard(),
          members: d.members,
          ...d.limits,
          revision: d.revision,
        });
        setConnected(true);
        setError("");
        return true;
      }
      const data = await call("history", value, {
        before: Number.MAX_SAFE_INTEGER,
      });
      let before = data.next;
      while (before && request === version.current) {
        const batch = await call("history", value, { before });
        if (batch.next && batch.next >= before)
          throw Error("Invalid history cursor");
        data.runs.push(...batch.runs);
        before = batch.next;
      }
      const key = path.split("/")[2];
      const index = (data.runs as Run[]).findIndex(
        (r) =>
          r.id === key ||
          (project.key === "main" &&
            "EXE-" + r.number.toString(36).toUpperCase() ===
              key?.toUpperCase()) ||
          project.key.toUpperCase() +
            "-EXE-" +
            r.number.toString(36).toUpperCase() ===
            key?.toUpperCase(),
      );
      if (request !== version.current) return false;
      if (index >= 0) {
        const full = await call("history", value, {
          number: data.runs[index].number,
        });
        if (full.runs.length) data.runs[index] = full.runs[0];
      }
      if (request !== version.current) return false;
      if (!Array.isArray(data.runs))
        throw new Error("Execution history is unavailable.");
      accountId.current = value;
      setRuns(data.runs.map((r: Run) => ({ ...r, projectKey: project.key })));
      label(data.projectRole);
      setAgents(data.agents || []);
      setOfflineAfter(data.offlineAfter);
      if (data.workspace) {
        configure(data.workspace);
        setRole(data.role);
      }
      setNow(data.now);
      setConnected(true);
      setError("");
      setNotice("");
      return true;
    } catch (err) {
      if (request !== version.current) return false;
      if ((err as { status?: number }).status === 401) disconnect();
      if ((err as { status?: number }).status === 403) {
        setRuns([]);
        setConnected(false);
        location.replace("/projects");
      }
      setError(err instanceof Error ? err.message : "Unable to connect.");
      return false;
    } finally {
      if (request === version.current) setLoading(false);
    }
  }
  const poll = useEffectEvent(() => void refresh());
  const onRoute = useEffectEvent(() => {
    if (!connected || path.startsWith("/executions/")) void refresh();
  });
  useEffect(() => {
    const timer = setTimeout(() => onRoute(), 0);
    return () => clearTimeout(timer);
  }, [path]);
  const active = runs.some(
    (run) =>
      ["RUNNING", "QUEUED"].includes(run.status) || run.report === "Generating",
  );
  useEffect(() => {
    if (!connected || loading || !project) return;
    // A background tab waits, then refreshes once when it is shown again.
    let due = false;
    const show = () => {
      if (due && !document.hidden) poll();
    };
    const timer = setTimeout(
      () => {
        due = true;
        show();
      },
      active ? 8000 : 30000,
    );
    document.addEventListener("visibilitychange", show);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", show);
    };
  }, [active, connected, loading, queued, error, runs, project]);

  async function enqueue(values = settle(config, draft)) {
    if (!accountId.current || busy.current || previewRole || !project) return;
    busy.current = true;
    setSending(true);
    setNotice("");
    const key = JSON.stringify(values);
    const credential = accountId.current;
    const id =
      pending.current?.key === key ? pending.current.id : crypto.randomUUID();
    pending.current = { key, id };
    try {
      await call("enqueue", credential, { ...values, id });
    } catch (err) {
      if (accountId.current !== credential) return;
      const status = (err as { status?: number }).status;
      if (status === 401) disconnect();
      {
        setNotice(
          err instanceof Error ? err.message : "Unable to queue the run.",
        );
        return;
      }
    } finally {
      busy.current = false;
      setSending(false);
    }
    if (accountId.current !== credential) return;
    pending.current = null;
    setQueued(id);
    setDrawer(false);
    router.push(root + "/executions/" + id);
    await refresh();
  }
  async function cancel(id: string) {
    if (!accountId.current || previewRole || !project) return;
    try {
      await call("cancel", accountId.current, { id });
    } catch (err) {
      if ((err as { status?: number }).status === 401) return disconnect();
      // Finished in the meantime. The refresh below shows the result.
      if ((err as { status?: number }).status !== 409) throw err;
    }
    await refresh();
  }
  const selected = runs.find((r) => r.id === queued);
  function open() {
    setError("");
    void refresh();
  }
  async function fetchReport(id: string) {
    const value = accountId.current;
    try {
      const data = await call("report", value, { id });
      if (!value || value !== accountId.current) throw Error();
      const bytes = Uint8Array.from(atob(data.html), (c) => c.charCodeAt(0));
      return await new Response(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).text();
    } catch (e) {
      if ((e as { status?: number }).status === 401) disconnect();
      throw Error("Report expired or unavailable. Refresh and try again.");
    }
  }
  async function modify(change: object) {
    if (previewRole) throw Error("Preview is read-only.");
    if (!project) return adminChange(change);
    const current = accountId.current;
    if (!current) throw Error("Connect first.");
    try {
      const result = await call("settings", current, {
        revision: config.revision,
        ...change,
      });
      if (current !== accountId.current) throw Error("Disconnected.");
      await Promise.all([refresh(), reloadDirectory()]);
      if (current !== accountId.current) throw Error("Disconnected.");
      return result;
    } catch (e) {
      if ((e as { status?: number }).status === 401) disconnect();
      else if ((e as { status?: number }).status === 409) await refresh();
      throw e;
    }
  }
  const available = agents.filter(
    (a) =>
      now - a.seen < offlineAfter &&
      !config.stopped.includes(a.name) &&
      !runs.some(
        (r) =>
          r.runner === a.name &&
          (r.status === "RUNNING" || r.report === "Generating"),
      ),
  );
  const online = available.length > 0;
  const workspaceDefaults = normalize(config, {
    ...defaults,
    environment: hasPersonal ? defaults.environment : config.defaultEnv,
  });

  return {
    ...scope,
    adminChange,
    root,
    roleLabel,
    drawer,
    config,
    role,
    modify,
    personalize,
    personal,
    available,
    workspaceDefaults,
    setDrawer,
    launch,
    agents,
    online,
    now,
    offlineAfter,
    fetchReport,
    display,
    date,
    setDisplay,
    draft,
    prepare,
    defaults,
    save,
    runs,
    connected,
    disconnect,
    open,
    refresh,
    loading,
    error,
    notice,
    sending,
    enqueue,
    cancel,
    selected,
    queued,
    user,
  };
}
const Workspace = createContext<ReturnType<typeof useWorkspace> | null>(null);
export function usePortal() {
  const value = useContext(Workspace);
  if (!value) throw new Error("Missing portal layout");
  return value;
}

export function PortalShell({ children }: { children: ReactNode }) {
  return (
    <Gate>
      {(user, expire) => (
        <Entry user={user} expire={expire}>
          {(scope) => (
            <SignedIn
              key={user.id + ":" + scope.project?.key + ":" + scope.previewRole}
              scope={scope}
              user={user}
              expire={expire}
            >
              {children}
            </SignedIn>
          )}
        </Entry>
      )}
    </Gate>
  );
}
function SignedIn({
  scope,
  children,
  user,
  expire,
}: {
  children: ReactNode;
  scope: Scope;
  user: Member;
  expire: () => void;
}) {
  const state = useWorkspace(user, expire, scope);
  const { root, project, previewRole } = state;
  const pathname = usePathname().slice(root.length);
  const inAccount = pathname === "/account";
  const admin = user.role === "Team Admin" && !previewRole;
  useEffect(() => {
    let dirty = false;
    const changed = (e: Event) => {
      if ((e.target as Element).closest("form")) dirty = true;
    };
    const prevent = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const changingProject = (e: MouseEvent) => {
      const link = (e.target as Element).closest("a");
      if (!dirty || !link || e.ctrlKey || e.metaKey || link.target === "_blank")
        return;
      if (!link.pathname.startsWith(root + "/") || !root) {
        if (!window.confirm("Discard unsaved changes and leave this page?")) {
          e.preventDefault();
          e.stopPropagation();
        } else dirty = false;
      }
    };
    document.addEventListener("click", changingProject, true);
    const saved = () => {
      dirty = false;
    };
    document.addEventListener("input", changed);
    document.addEventListener("submit", saved);
    window.addEventListener("beforeunload", prevent);
    return () => {
      document.removeEventListener("click", changingProject, true);
      document.removeEventListener("input", changed);
      document.removeEventListener("submit", saved);
      window.removeEventListener("beforeunload", prevent);
    };
  }, [pathname, root]);
  const [collapsed, collapse] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [issue, warn] = useState("");
  const logout = () =>
    signOut(user.id).catch(() => warn("Sign out failed. Please retry."));
  if (!state.connected)
    return (
      <main className="login">
        <div className="panel pad stack">
          {state.error ? (
            <>
              <p role="alert">{state.error}</p>
              <button className="primary" onClick={() => state.refresh()}>
                Retry
              </button>
              <button onClick={logout}>Sign out</button>
            </>
          ) : (
            <p>Loading workspace…</p>
          )}
          {issue}
        </div>
      </main>
    );
  return (
    <Workspace.Provider value={state}>
      <div
        className={
          "workspace " +
          (collapsed ? "slim " : "") +
          (state.display.compact ? "compact" : "")
        }
      >
        <aside className={expanded ? "visible" : ""}>
          <Link
            href="/projects"
            className="brand"
            onClick={() => setExpanded(false)}
          >
            <span>
              <Play size={18} fill="currentColor" />
            </span>
            TestMate
          </Link>
          <nav
            aria-label="Main"
            id="navigation"
            className={expanded ? "expanded" : ""}
          >
            {project &&
              navigation.map(({ label, href, icon: Icon }) => (
                <Link
                  key={href}
                  href={projectUrl(project.key, href)}
                  title={label}
                  aria-label={label}
                  aria-current={
                    (pathname === "/dashboard" && href === "/") ||
                    pathname === href ||
                    (href !== "/" && pathname.startsWith(href + "/"))
                      ? "page"
                      : undefined
                  }
                  onClick={() => setExpanded(false)}
                >
                  <Icon />
                  <span>{label}</span>
                </Link>
              ))}
            <Link
              aria-current={pathname === "/projects" ? "page" : undefined}
              href="/projects"
            >
              <Layers3 />
              <span>My projects</span>
            </Link>
            {admin && (
              <Link
                href="/admin"
                aria-current={pathname === "/admin" ? "page" : undefined}
              >
                <Settings2 />
                <span>Workspace admin</span>
              </Link>
            )}
          </nav>
          {project && state.config.github && (
            <p className="agentLink">● GitHub runs are on</p>
          )}
          {project && (
            <Link
              href={root + "/runners"}
              className="agentLink"
              onClick={() => setExpanded(false)}
            >
              {state.connected
                ? state.online
                  ? "● Runner available"
                  : "○ No idle runner"
                : "○ Disconnected"}
            </Link>
          )}
        </aside>
        <div className="canvas">
          <header className="toolbar">
            <button
              className="icon collapseNav"
              aria-label="Toggle sidebar"
              onClick={() => collapse(!collapsed)}
            >
              <PanelLeft />
            </button>
            <Switcher />
            <div className="session">
              {project &&
                !inAccount &&
                state.config.rights?.includes("run") && (
                  <button
                    disabled={state.config.paused}
                    className="primary"
                    onClick={() => state.launch()}
                  >
                    <Plus />
                    New execution
                  </button>
                )}
              {!previewRole && (
                <Link
                  className="icon"
                  aria-label="My account"
                  title="My account"
                  href={root + "/account"}
                >
                  <UserRound />
                </Link>
              )}
              <button
                className="account"
                aria-label="Sign out"
                onClick={logout}
                disabled={state.sending}
              >
                <LogOut /> Sign out
              </button>
              <button
                className="menu"
                aria-controls="navigation"
                aria-label="Navigation menu"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? <X /> : <Menu />}
              </button>
            </div>
          </header>
          <main className="wrap">
            {issue && <p role="alert">{issue}</p>}
            {state.config.paused && (
              <p className="err">New executions are paused by a team admin.</p>
            )}
            {state.error && state.connected && (
              <p className="err" role="alert">
                {state.error}
              </p>
            )}
            <PreviewBanner />
            {pathname === "/projects" ? (
              <MyProjects />
            ) : inAccount && !previewRole ? (
              <AccountView />
            ) : pathname === "/settings" ? (
              <ProjectSettings />
            ) : (
              children
            )}
          </main>
        </div>
      </div>
      {state.drawer && <Drawer />}
    </Workspace.Provider>
  );
}
