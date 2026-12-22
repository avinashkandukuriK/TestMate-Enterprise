"use client";
import { useState, useRef, useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { account, signOut } from "./account";
import { projectUrl, type Directory, type Summary } from "@/lib/portfolio";
import type { Member } from "@/lib/policy";
import {
  ChevronDown,
  Check,
  Star,
  ArrowRight,
  Layers3,
  Settings2,
  Glasses,
} from "lucide-react";
import Link from "next/link";
import { usePortal } from "./portal-shell";

export type Scope = {
  directory: Directory;
  project?: Summary;
  previewRole: string;
  setDirectory: (d: Directory) => void;
  preview: (v: string) => void;
};
export function Entry({
  user,
  expire,
  children,
}: {
  user: Member;
  expire: () => void;
  children: (v: Scope) => ReactNode;
}) {
  const path = usePathname(),
    [d, set] = useState<Directory>(),
    [error, warn] = useState(""),
    [previewRole, toggle] = useState("");
  const storage = "tm.preview." + user.id;
  const key = path.match(/^\/projects\/([^/]+)\//)?.[1];
  function preview(v: string) {
    if (v) sessionStorage.setItem(storage, JSON.stringify([key, v]));
    else sessionStorage.removeItem(storage);
    toggle(v);
  }
  useEffect(() => {
    let alive = true;
    account("portfolio", { kind: "directory" }, user.id)
      .then((data) => {
        if (!alive) return;
        set(data);
        if (user.role === "Team Admin") {
          let k = "",
            r = "";
          try {
            [k, r] = JSON.parse(sessionStorage.getItem(storage) || "[]");
          } catch {}
          if (
            k === key &&
            data.rules.some((a: { name: string }) => a.name === r)
          )
            toggle(r);
          else toggle("");
        }
      })
      .catch((e) => {
        if (alive) {
          if (e.status === 401) expire();
          else warn(e.message);
        }
      });
    return () => {
      alive = false;
    };
    // Load permissions when the signed-in account or project changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, key]);
  const list = d?.projects.filter((p) => p.status === "Active") || [];
  const project = list.find((p) => p.key === key);
  const legacy = !key && !["/account", "/admin", "/projects"].includes(path);
  const target = legacy
    ? path !== "/"
      ? list.find((p) => p.key === "main")
      : list.length === 1
        ? list[0]
        : list.find((p) => p.key === d?.home)
    : undefined;
  useEffect(() => {
    if (!d) return;
    if (legacy)
      location.replace(
        target ? projectUrl(target.key, path) + location.search : "/projects",
      );
    else if (
      (key && !project) ||
      (path === "/admin" && user.role !== "Team Admin")
    )
      location.replace("/projects");
  }, [d, legacy, key, project, path, target, user.role]);
  if (error)
    return (
      <main className="login">
        <div className="panel pad stack">
          <p role="alert">{error}</p>
          <button onClick={() => location.reload()}>Retry</button>
          <button onClick={() => signOut(user.id)}>Sign out</button>
        </div>
      </main>
    );
  if (
    !d ||
    legacy ||
    (key && !project) ||
    (path === "/admin" && user.role !== "Team Admin")
  )
    return <main className="login">Opening workspace…</main>;
  return children({
    directory: d,
    project,
    previewRole: project ? previewRole : "",
    setDirectory: set,
    preview,
  });
}
function ordered(d: Directory) {
  return d.projects
    .filter((p) => p.status === "Active")
    .sort(
      (a, b) =>
        Number(d.favorites.includes(b.key)) -
          Number(d.favorites.includes(a.key)) || a.name.localeCompare(b.name),
    );
}
export function Switcher() {
  const { project, directory, user, previewRole, preview, roleLabel } =
    usePortal();
  const [query, search] = useState("");
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      if (menu.current && !menu.current.contains(e.target as Node))
        menu.current.open = false;
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menu.current) menu.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  if (!project)
    return (
      <Link href="/projects" className="switchName">
        <Layers3 /> My projects
      </Link>
    );
  return (
    <details ref={menu} className="switcher">
      <summary title="Switch project or preview a role">
        <span className="monogram">
          {project.key.slice(0, 2).toUpperCase()}
        </span>
        <span className="switchName">
          {project.name}
          <small>{roleLabel}</small>
        </span>
        <ChevronDown />
      </summary>
      <div className="panel pad stack switchList">
        <label>
          Switch project
          <input
            type="search"
            placeholder="Search projects"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        {ordered(directory)
          .filter((p) =>
            (p.name + " " + p.key).toLowerCase().includes(query.toLowerCase()),
          )
          .map((p) => (
            <a key={p.key} className="row" href={projectUrl(p.key)}>
              {p.key === project.key ? (
                <Check />
              ) : directory.favorites.includes(p.key) ? (
                <Star />
              ) : (
                <Layers3 />
              )}
              <b>{p.name}</b>
              <small>{p.role}</small>
            </a>
          ))}
        <Link href="/projects" className="textlink">
          All my projects
        </Link>
        {user.role === "Team Admin" && !previewRole && (
          <Link href="/admin" className="textlink">
            <Settings2 /> Workspace administration
          </Link>
        )}
        {user.role === "Team Admin" && (
          <label>
            View as role
            <select
              aria-label="View as role"
              value={previewRole}
              onChange={(e) => preview(e.target.value)}
            >
              <option value="">Team Admin</option>
              {directory.rules.map((r) => (
                <option key={r.name}>{r.name}</option>
              ))}
            </select>
          </label>
        )}
      </div>
    </details>
  );
}
export function PreviewBanner() {
  const { previewRole, preview } = usePortal();
  return previewRole ? (
    <div className="scopeNote row">
      <Glasses />
      Previewing as {previewRole} · Read only
      <button className="secondary" onClick={() => preview("")}>
        Exit preview
      </button>
    </div>
  ) : null;
}
export function MyProjects() {
  const { directory, adminChange, user } = usePortal();
  const [query, search] = useState(""),
    [error, warn] = useState("");
  const rows = ordered(directory).filter((p) =>
    (p.name + " " + p.key).toLowerCase().includes(query.toLowerCase()),
  );
  function pref(key: string, favorite: boolean) {
    warn("");
    adminChange({ kind: "preferences", key, favorite }).catch((e) =>
      warn(e.message),
    );
  }
  return (
    <div className="stack">
      <div className="row">
        <div>
          <h1>My projects</h1>
          <p>Welcome, {user.name}. Choose a project to continue.</p>
        </div>
        {user.role === "Team Admin" && (
          <Link className="secondary" href="/admin">
            Manage projects
          </Link>
        )}
      </div>
      <input
        type="search"
        aria-label="Search my projects"
        placeholder="Search by name or key"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      <div className="projectGrid">
        {rows.map((p) => (
          <section key={p.key} className="panel pad stack">
            <div className="row">
              <span className="monogram">{p.key.toUpperCase()}</span>
              <button
                className="icon"
                aria-label={"Favorite " + p.name}
                aria-pressed={directory.favorites.includes(p.key)}
                onClick={() => pref(p.key, true)}
              >
                <Star
                  fill={
                    directory.favorites.includes(p.key)
                      ? "currentColor"
                      : "none"
                  }
                />
              </button>
            </div>
            <div>
              <h2>{p.name}</h2>
              <p>
                {p.role} · {p.environments.length}{" "}
                {p.environments.length === 1 ? "environment" : "environments"}
              </p>
            </div>
            <p>{p.description || p.repository}</p>
            <div className="row">
              <button
                className="textlink"
                aria-pressed={directory.home === p.key}
                onClick={() => pref(p.key, false)}
              >
                {directory.home === p.key ? "Clear default" : "Set as default"}
              </button>
              <Link className="primary" href={projectUrl(p.key)}>
                Open project <ArrowRight />
              </Link>
            </div>
          </section>
        ))}
      </div>
      {!rows.length && (
        <p>
          {query
            ? "No matching projects."
            : "No active projects assigned. Contact your team administrator."}
        </p>
      )}
    </div>
  );
}
