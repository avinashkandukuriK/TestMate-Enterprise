"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Play, Menu, X, KeyRound, LogOut, LoaderCircle } from "lucide-react";
import {
  initial,
  loadDefaults,
  navigation,
  preferenceKey,
} from "@/lib/portal-data";
import type { ExecutionRequest } from "@/lib/execution-contract";

export type Run = {
  id: string;
  status: string;
  created_at: number;
  duration_ms: number;
  request: ExecutionRequest;
  tests: {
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
  const [draft, setDraft] = useState(initial);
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
      const saved = loadDefaults();
      setDefaults(saved);
      setDraft(saved);
    }, 0);
    return () => clearTimeout(id);
  }, []);
  function save(values: ExecutionRequest) {
    const data = { ...values, executionId: values.grep.slice(1) };
    localStorage.setItem(preferenceKey, JSON.stringify(data));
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
  const disconnect = useCallback(() => {
    token.current = "";
    version.current++;
    pending.current = null;
    setConnected(false);
    setRuns([]);
    setError("");
    setQueued("");
    setNotice("");
    setLoading(false);
  }, []);
  const refresh = useCallback(
    async (candidate?: string) => {
      const value = candidate ?? token.current;
      if (!value) return false;
      const request = ++version.current;
      setLoading(true);
      try {
        const data = await call("history", value);
        if (request !== version.current) return false;
        if (!Array.isArray(data.runs))
          throw new Error("Execution history is unavailable.");
        token.current = value;
        setRuns(data.runs);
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
    },
    [disconnect],
  );
  const active = runs.some((run) => ["RUNNING", "QUEUED"].includes(run.status));
  useEffect(() => {
    if (
      !connected ||
      loading ||
      (!active && (!queued || runs.some((run) => run.id === queued))) ||
      error
    )
      return;
    const timer = setTimeout(() => void refresh(), 8000);
    return () => clearTimeout(timer);
  }, [active, connected, loading, refresh, queued, error, runs]);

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
      if (status !== 409) {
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
    await refresh();
  }
  const selected = runs.find((r) => r.id === queued);
  function open() {
    setError("");
    show();
  }
  return {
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
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState("");
  return (
    <Workspace.Provider value={state}>
      <header className="top">
        <div className="wrap bar">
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
                aria-current={pathname === href ? "page" : undefined}
                onClick={() => setExpanded(false)}
              >
                <Icon />
                {label}
              </Link>
            ))}
          </nav>
          <div className="session">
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
        </div>
      </header>
      <main className="wrap">{children}</main>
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
            Use the operator token from your test machine. It stays in memory
            until you disconnect or reload.
          </p>
          <label>
            Operator token
            <input
              type="password"
              autoFocus
              required
              autoComplete="off"
              placeholder="Paste token value"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          <p className="hint">
            In the framework folder, open <code>.env.operator</code> and copy
            the value after the equals sign.
          </p>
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
