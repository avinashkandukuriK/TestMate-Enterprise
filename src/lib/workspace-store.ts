import { githubEnabled } from "./github";
import { init, assigned, rights, type Registry, type Grant } from "./portfolio";
import { writeVersion } from "./blob-version";
import { get, head, put, BlobPreconditionFailedError } from "@vercel/blob";
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { createHash, timingSafeEqual, randomUUID } from "node:crypto";
import {
  roles,
  active,
  browsers,
  isEnv,
  standard,
  tagOf,
  type Config,
  type Role,
  type Profile,
  type Case,
} from "./policy";
import { remoteTags, browserProjects } from "./execution-contract";
export type Account = Config["members"][number] & {
  favorites?: string[];
  home?: string;
  passwordHash?: string;
  link?: { hash: string; until: number; purpose: "activate" | "reset" };
  sessions?: { hash: string; expires: number; idle: number; seen: number }[];
  digest?: string;
};
type Private = Omit<Config, "members"> &
  Registry & {
    members: Account[];
    initialized?: boolean;
    serial?: number;
    limits?: Record<string, { until: number; count: number }>;
  };
export type Snapshot = { config: Private; etag?: string };
const path = "testmate/workspace.json";
const local = () =>
  join(process.env.TESTMATE_LOCAL_DIR || ".testmate", "workspace.json");
export class PolicyError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
function check(
  value: unknown,
  message = "Invalid workspace settings.",
): asserts value {
  if (!value) throw new PolicyError(message);
}
function fresh(): Private {
  return { ...standard(), members: [] };
}
export async function load(): Promise<Snapshot> {
  if (process.env.VERCEL) {
    if (process.env.VERCEL_ENV !== "production")
      throw new PolicyError("Production storage required.", 503);
    const blob = await get(path, { access: "private", useCache: false });
    if (!blob) return { config: fresh() };
    if (blob.statusCode !== 200) throw Error();
    return {
      config: await new Response(blob.stream).json(),
      etag: blob.blob.etag,
    };
  }
  try {
    return { config: JSON.parse(readFileSync(local(), "utf8")) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT")
      return { config: fresh() };
    throw e;
  }
}
export async function persist(
  { config, etag }: Snapshot,
  expected: number,
  authOnly = false,
) {
  const stale = () =>
    new PolicyError("Settings changed. Refresh and retry.", 409);
  if (config.revision !== expected) throw stale();
  const serial = config.serial ?? 0;
  config.serial = serial + 1;
  if (!authOnly) config.revision++;
  const data = JSON.stringify(config);
  if (process.env.VERCEL) {
    try {
      const version = etag
        ? await writeVersion(etag, () => head(path))
        : undefined;
      if (version === null) throw stale();
      await put(path, data, {
        access: "private",
        addRandomSuffix: false,
        contentType: "application/json",
        ...(version
          ? { allowOverwrite: true, ifMatch: version }
          : { allowOverwrite: false }),
      });
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError) throw stale();
      throw e;
    }
  } else {
    const file = local();
    mkdirSync(join(file, ".."), { recursive: true, mode: 0o700 });
    try {
      const previous = JSON.parse(readFileSync(file, "utf8"));
      if (previous.revision !== expected || (previous.serial ?? 0) !== serial)
        throw stale();
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
    const tmp = file + "." + randomUUID();
    writeFileSync(tmp, data, { mode: 0o600 });
    renameSync(tmp, file);
  }
}
export function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export function equal(secret: string | undefined, value: string) {
  return (
    !!secret &&
    secret.length >= 32 &&
    timingSafeEqual(Buffer.from(digest(secret)), Buffer.from(digest(value)))
  );
}
export function origin(req: Request) {
  const url = process.env.TESTMATE_ORIGIN;
  if (
    !url ||
    new URL(url).origin !== url ||
    (!url.startsWith("https://") &&
      (process.env.VERCEL ||
        !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)))
  )
    throw new PolicyError("Configure TESTMATE_ORIGIN.", 503);
  if (
    req.headers.get("origin") !== url ||
    req.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    throw new PolicyError("Invalid request origin.", 403);
  return url;
}
export const cookieName = () =>
  process.env.TESTMATE_ORIGIN?.startsWith("https:")
    ? "__Host-testmate"
    : "testmate";
export function current(req: Request, s: Snapshot) {
  const raw = req.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((v) => v.startsWith(cookieName() + "="))
    ?.split("=")[1];
  if (!raw) return;
  const now = Date.now(),
    hash = digest(raw);
  for (const user of s.config.members) {
    if (user.disabled || !user.passwordHash) continue;
    const session = user.sessions?.find(
      (v) => v.hash === hash && v.expires > now && v.seen + v.idle > now,
    );
    if (session) return { user, session };
  }
}
export async function authorize(req: Request, machine: boolean) {
  const header = req.headers.get("authorization"),
    key = req.headers.get("x-testmate-project") ?? "main";
  const preview = req.headers.get("x-testmate-preview") || "";
  if (!machine) {
    if (header) throw new PolicyError("Sign in required.", 401);
    origin(req);
  } else if (!header?.startsWith("Bearer "))
    throw new PolicyError("Runner access denied.", 401);
  const snapshot = await load(),
    c = snapshot.config,
    { projects, rules, limits } = init(c);
  const p = projects.find((v) => v.key === key),
    user = machine ? undefined : current(req, snapshot)?.user;
  if (!machine && (!user || user.id !== req.headers.get("x-testmate-user")))
    throw new PolicyError("Please sign in again.", 401);
  const denied = () =>
    new PolicyError(
      "This project is unavailable. Select another project.",
      403,
    );
  if (!p) throw denied();
  const raw = p.settings ?? c;
  let name = "Viewer";
  if (machine) {
    const token = header!.slice(7),
      runner = process.env.TESTMATE_RUNNER_TOKEN;
    const valid = p.runnerHash
      ? equal(p.runnerHash, digest(token))
      : key === "main" &&
        equal(runner, token) &&
        runner !== process.env.TESTMATE_OPERATOR_TOKEN &&
        runner !== process.env.TESTMATE_ADMIN_TOKEN;
    if (!valid || preview) throw new PolicyError("Runner access denied.", 401);
  } else if (user) {
    name = assigned(p, user);
    if (!name) throw denied();
    if (preview) {
      if (user.role !== "Team Admin" || !rules.some((r) => r.name === preview))
        throw denied();
      name = preview;
    }
  }
  if (
    p.status !== "Active" &&
    !(
      machine && /\/(update|publish|heartbeat)$/.test(new URL(req.url).pathname)
    )
  )
    throw denied();
  const allowed = rights(
    rules,
    name,
    key === "main" &&
      !preview &&
      !Object.hasOwn(p.assignments, user?.id ?? "") &&
      !!user?.legacySuiteAccess,
  );
  const config = {
    ...raw,
    scoped: key !== "main",
    rights: allowed,
    max: Math.min(raw.max, limits.max),
    days: Math.min(raw.days, limits.days),
    paused: raw.paused || limits.paused,
    revision: c.revision,
    github: githubEnabled(key),
  };
  const role: Role =
    roles.find((r) => r === name) ??
    (allowed.includes("run") ? "Developer" : "Viewer");
  return { snapshot, role, user, key, config, raw, allowed, preview, name };
}
export function publicUser(m: Account) {
  const { id, name, email, role, disabled, lastLogin, legacySuiteAccess } = m;
  return {
    id,
    name,
    email,
    role,
    disabled,
    lastLogin,
    legacySuiteAccess,
    joined: !!m.passwordHash,
    invitedUntil: m.link?.purpose === "activate" ? m.link.until : undefined,
  };
}
export function visible(c: Config, role: Role): Config {
  const {
    rights,
    scoped,
    revision,
    paused,
    max,
    days,
    defaultEnv,
    profiles,
    disabled,
    stopped,
    inventory,
    synced,
    source,
    syncRequested,
    github,
  } = c;
  return {
    rights,
    scoped,
    revision,
    paused,
    max,
    days,
    defaultEnv,
    profiles,
    disabled,
    stopped,
    inventory,
    synced,
    source,
    syncRequested,
    github,
    members: role === "Team Admin" ? c.members.map(publicUser) : [],
  };
}
function text(v: unknown, max = 100) {
  check(typeof v === "string" && v.trim().length > 0 && v.length <= max);
  return v.trim();
}
function flag(v: unknown) {
  check(typeof v === "boolean");
  return v;
}
function count(v: unknown, max = 8) {
  check(typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= max);
  return v;
}
function endpoint(v: unknown) {
  if (v === "") return "";
  const val = text(v, 500);
  check(URL.canParse(val), "Enter a valid URL.");
  const u = new URL(val);
  check(
    ["http:", "https:"].includes(u.protocol) &&
      !u.username &&
      !u.password &&
      !u.hash &&
      !u.search,
    "Use a base URL without credentials or query parameters.",
  );
  return u.href;
}
function profile(v: Profile) {
  check(
    v &&
      ["UI", "API", "Both"].includes(v.mode) &&
      Array.isArray(v.browsers) &&
      v.browsers.length <= 4 &&
      v.browsers.every((b) => browsers.some((x) => x === b)),
  );
  check(
    v.mode === "API" || v.browsers.length,
    "Select a browser for UI tests.",
  );
  return {
    enabled: flag(v.enabled),
    maintenance: flag(v.maintenance),
    max: count(v.max),
    mode: v.mode,
    browsers: [...new Set(v.browsers)],
    url: endpoint(v.url),
    api: endpoint(v.api),
    localOnly: v.localOnly === true,
  };
}
function toggle(list: string[], key: string, enabled: boolean) {
  return enabled
    ? list.filter((v) => v !== key)
    : Array.from(new Set([...list, key]));
}
export async function modify(
  s: Snapshot,
  b: Record<string, unknown>,
  machine = false,
  c: Config,
  allowed: Grant[],
) {
  if (machine) {
    check(
      b.kind === "inventory" &&
        Array.isArray(b.cases) &&
        b.cases.length > 0 &&
        b.cases.length <= 5000,
    );
    c.inventory = b.cases.map((item: Case) => {
      check(
        item &&
          Array.isArray(item.tags) &&
          Array.isArray(item.projects) &&
          item.tags.every((t) => remoteTags.includes(t)) &&
          item.projects.every((t) => browserProjects.some((p) => p === t)),
      );
      return {
        name: text(item.name, 500),
        tags: [...new Set(item.tags.map(tagOf))],
        projects: [...new Set(item.projects)],
      };
    });
    c.synced = Date.now();
    c.source = text(b.source, 64);
  } else {
    const grant =
      b.kind === "sync"
        ? "suite"
        : b.kind === "policies" || b.kind === "retention"
          ? "policy"
          : b.kind;
    if (!allowed.includes(grant as Grant))
      throw new PolicyError("Insufficient permissions.", 403);
    const { limits } = init(s.config);
    if (
      (b.kind === "policies" && Number(b.max) > limits.max) ||
      (b.kind === "retention" && Number(b.days) > limits.days)
    )
      throw new PolicyError("Exceeds workspace limits.", 403);
    switch (b.kind) {
      case "sync":
        c.syncRequested = Date.now();
        break;
      case "suite": {
        const tag = text(b.tag);
        check(remoteTags.includes(tag));
        c.disabled = toggle(c.disabled, tagOf(tag), flag(b.enabled));
        break;
      }
      case "runner": {
        const name = text(b.name, 64);
        check(/^[\w.-]+$/.test(name));
        c.stopped = toggle(c.stopped, name, flag(b.enabled));
        break;
      }
      case "environment": {
        check(isEnv(b.env) && isEnv(b.defaultEnv));
        c.profiles[b.env] = profile(b.profile as Profile);
        c.defaultEnv = b.defaultEnv;
        check(
          active(c.profiles[c.defaultEnv]),
          "Choose an enabled default environment.",
        );
        break;
      }
      case "policies":
        c.max = count(b.max);
        c.paused = flag(b.paused);
        break;
      case "retention":
        c.days = count(b.days, 10);
        break;
      default:
        throw new PolicyError("Unknown change.");
    }
  }
  await persist(s, machine ? s.config.revision : Number(b.revision));
  return { revision: s.config.revision };
}
