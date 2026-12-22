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
import {
  Plus,
  PanelLeft,
  Play,
  Menu,
  X,
  KeyRound,
  LogOut,
  LoaderCircle,
} from "lucide-react";
import {
  initial,
  loadDefaults,
  navigation,
  preferenceKey,
} from "@/lib/portal-data";
import type { ExecutionRequest } from "@/lib/execution-contract";

import { standard, normalize, type Role } from "@/lib/policy";
import { Preferences } from "./preferences";
import { Sheet } from "./management";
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
  counts?: { total: number; passed: number; skipped: number };
  number: number;
  started: number | null;
  updated_at: number;
  runner: string | null;
  report: string | null;
  expires: number | null;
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
async function call(action: string, token: string, body?: object) {
  const response = await fetch("/api/runs/" + action, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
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

function useWorkspace(show: () => void, close: () => void) {
  const router = useRouter();
  const path = usePathname();
  const [drawer, setDrawer] = useState(false);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [now, setNow] = useState(0);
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
  const [role, setRole] = useState<Role>("Developer");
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

  const token = useRef("");
  const version = useRef(0);
  const pending = useRef<{ key: string; id: string } | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const pref = JSON.parse(localStorage.getItem("tm.view") || "null");
        if (pref) {
          new Intl.DateTimeFormat(pref.locale, { timeZone: pref.zone });
          setDisplay(pref);
        }
      } catch {}
      setNow(Date.now());
      const saved = loadDefaults();
      try {
        markPersonal(!!localStorage.getItem(preferenceKey));
      } catch {}
      setDefaults(saved);
      setDraft(saved);
    }, 0);
    return () => clearTimeout(id);
  }, []);
  function save(values: ExecutionRequest) {
    const data = { ...values, executionId: values.grep.slice(1) };
    localStorage.setItem(preferenceKey, JSON.stringify(data));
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
    if (role === "Viewer" || config.paused) {
      setError(
        role === "Viewer"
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
    token.current = "";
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
  async function refresh(candidate?: string) {
    const value = candidate ?? token.current;
    if (!value) return false;
    const request = ++version.current;
    setLoading(true);
    try {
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
          "EXE-" + r.number.toString(36).toUpperCase() === key?.toUpperCase(),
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
      token.current = value;
      setRuns(data.runs);
      setAgents(data.agents || []);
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
      if ((err as { status?: number }).status === 401 && !candidate)
        disconnect();
      setError(err instanceof Error ? err.message : "Unable to connect.");
      return false;
    } finally {
      if (request === version.current) setLoading(false);
    }
  }
  const poll = useEffectEvent(() => void refresh());
  const onRoute = useEffectEvent(() => {
    if (connected && path.startsWith("/executions/")) void refresh();
  });
  useEffect(() => {
    onRoute();
  }, [path]);
  const active = runs.some(
    (run) =>
      ["RUNNING", "QUEUED"].includes(run.status) || run.report === "Generating",
  );
  useEffect(() => {
    if (!connected || loading) return;
    const timer = setTimeout(() => poll(), active ? 8000 : 30000);
    return () => clearTimeout(timer);
  }, [active, connected, loading, queued, error, runs]);

  async function enqueue() {
    if (!token.current || busy.current) return;
    busy.current = true;
    setSending(true);
    setNotice("");
    const key = JSON.stringify(draft);
    const credential = token.current;
    const id =
      pending.current?.key === key ? pending.current.id : crypto.randomUUID();
    pending.current = { key, id };
    try {
      await call("enqueue", credential, { ...draft, id });
    } catch (err) {
      if (token.current !== credential) return;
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
    if (token.current !== credential) return;
    pending.current = null;
    setQueued(id);
    setDrawer(false);
    router.push("/executions/" + id);
    await refresh();
  }
  const selected = runs.find((r) => r.id === queued);
  function open() {
    setError("");
    show();
  }
  async function fetchReport(id: string) {
    const value = token.current;
    try {
      const data = await call("report", value, { id });
      if (!value || value !== token.current) throw Error();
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
    const current = token.current;
    if (!current) throw Error("Connect first.");
    try {
      const result = await call("settings", current, {
        revision: config.revision,
        ...change,
      });
      if (current !== token.current) throw Error("Disconnected.");
      await refresh();
      if (current !== token.current) throw Error("Disconnected.");
      return result;
    } catch (e) {
      if ((e as { status?: number }).status === 401) disconnect();
      else if ((e as { status?: number }).status === 409) await refresh();
      throw e;
    }
  }
  const available = agents.filter(
    (a) =>
      now - a.seen < 75000 &&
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
    selected,
    queued,
    closeLogin: () => {
      if (!token.current) disconnect();
      close();
    },
  };
}
const Workspace = createContext<ReturnType<typeof useWorkspace> | null>(null);
export function usePortal() {
  const value = useContext(Workspace);
  if (!value) throw new Error("Missing portal layout");
  return value;
}

export function PortalShell({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const state = useWorkspace(
    () => dialog.current?.showModal(),
    () => dialog.current?.close(),
  );
  const pathname = usePathname();
  const [collapsed, collapse] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState("");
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
          <Link href="/" className="brand" onClick={() => setExpanded(false)}>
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
            {navigation.map(({ label, href, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                title={label}
                aria-label={label}
                aria-current={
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
          </nav>
          <Link
            href="/runners"
            className="agentLink"
            onClick={() => setExpanded(false)}
          >
            {state.connected
              ? state.online
                ? "● Runner available"
                : "○ No idle runner"
              : "○ Disconnected"}
          </Link>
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
            <strong>
              {navigation.find(
                (n) => pathname.split("/")[1] === n.href.slice(1),
              )?.label || "Executions"}
            </strong>
            <div className="session">
              {state.role !== "Viewer" && (
                <button
                  disabled={state.config.paused}
                  className="primary"
                  onClick={() => state.launch()}
                >
                  <Plus />
                  New execution
                </button>
              )}
              <button
                className="icon"
                aria-label="Personal preferences"
                title="Personal preferences"
                onClick={() => state.personalize(true)}
              >
                <UserRound />
              </button>
              {state.connected ? (
                <button
                  className="account"
                  onClick={state.disconnect}
                  disabled={state.sending}
                >
                  <LogOut />
                  Disconnect
                </button>
              ) : (
                <button className="account" onClick={state.open}>
                  <KeyRound />
                  Connect
                </button>
              )}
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
            {state.config.paused && (
              <p className="err">New executions are paused by a team admin.</p>
            )}
            {state.error && state.connected && (
              <p className="err" role="alert">
                {state.error}
              </p>
            )}
            {children}
          </main>
        </div>
      </div>
      {state.drawer && <Drawer />}
      {state.personal && (
        <Sheet
          title="Personal preferences"
          close={() => state.personalize(false)}
        >
          <Preferences />
        </Sheet>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="login-title"
        onCancel={state.closeLogin}
        onClose={() => setInput("")}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await state.refresh(input.trim())) state.closeLogin();
          }}
        >
          <div className="row">
            <h2 id="login-title">Connect to TestMate</h2>
            <button
              type="button"
              aria-label="Close"
              className="icon"
              onClick={state.closeLogin}
            >
              <X />
            </button>
          </div>
          <p>
            Use your member key, operator token or administrator token. It stays
            in memory until you disconnect or reload.
          </p>
          <label>
            Access key or token
            <input
              type="password"
              autoFocus
              required
              autoComplete="off"
              placeholder="Paste your credential"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>

          {state.error && (
            <p className="err" role="alert">
              {state.error}
            </p>
          )}
          <button
            className="primary wide"
            disabled={!input.trim() || state.loading}
          >
            {state.loading ? (
              <>
                <LoaderCircle className="spin" />
                Connecting...
              </>
            ) : (
              "Connect"
            )}
          </button>
        </form>
      </dialog>
    </Workspace.Provider>
  );
}
