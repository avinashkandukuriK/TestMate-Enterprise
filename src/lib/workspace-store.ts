import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import {
  createHash,
  randomBytes,
  timingSafeEqual,
  randomUUID,
} from "node:crypto";
import {
  active,
  browsers,
  isEnv,
  manages,
  roles,
  standard,
  tagOf,
  type Config,
  type Role,
  type Profile,
  type Case,
} from "./policy";
import { remoteTags, browserProjects } from "./execution-contract";
type Private = Omit<Config, "members"> & {
  members: (Config["members"][number] & { digest: string })[];
};
type Snapshot = { config: Private; etag?: string };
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
async function persist({ config, etag }: Snapshot, expected: number) {
  const stale = () =>
    new PolicyError("Settings changed. Refresh and retry.", 409);
  if (config.revision !== expected) throw stale();
  config.revision++;
  const data = JSON.stringify(config);
  if (process.env.VERCEL) {
    try {
      await put(path, data, {
        access: "private",
        addRandomSuffix: false,
        contentType: "application/json",
        ...(etag
          ? { allowOverwrite: true, ifMatch: etag }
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
      if (JSON.parse(readFileSync(file, "utf8")).revision !== expected)
        throw stale();
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
    const tmp = file + "." + randomUUID();
    writeFileSync(tmp, data, { mode: 0o600 });
    renameSync(tmp, file);
  }
}
function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
function equal(secret: string | undefined, value: string) {
  return (
    !!secret &&
    secret.length >= 32 &&
    timingSafeEqual(Buffer.from(digest(secret)), Buffer.from(digest(value)))
  );
}
export async function authorize(req: Request, machine: boolean) {
  const header = req.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const {
    TESTMATE_ADMIN_TOKEN: admin,
    TESTMATE_OPERATOR_TOKEN: operator,
    TESTMATE_RUNNER_TOKEN: runner,
  } = process.env;
  const deny = () => new PolicyError("Access denied. Check your token.", 401);
  if (token.length < 32) throw deny();
  if (
    (admin && (admin === operator || admin === runner)) ||
    (runner && runner === operator)
  )
    throw new PolicyError("Configure separate credentials.", 503);
  let role: Role = "Developer";
  if (machine && !equal(runner, token)) throw deny();
  const snapshot = await load();
  if (!machine) {
    if (equal(admin, token)) role = "Team Admin";
    else if (!equal(operator, token)) {
      const m = snapshot.config.members.find(
        (x) => !x.disabled && x.digest === digest(token),
      );
      if (!m) throw deny();
      if (!m.joined) {
        m.joined = true;
        await persist(snapshot, snapshot.config.revision);
      }
      role = m.role;
    }
  }
  return { snapshot, role };
}
export function visible(c: Private, role: Role): Config {
  return {
    ...c,
    members:
      role === "Team Admin"
        ? c.members.map(({ id, name, email, role, disabled, joined }) => ({
            id,
            name,
            email,
            role,
            disabled,
            joined,
          }))
        : [],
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
  };
}
function toggle(list: string[], key: string, enabled: boolean) {
  return enabled
    ? list.filter((v) => v !== key)
    : Array.from(new Set([...list, key]));
}
export async function modify(
  s: Snapshot,
  role: Role,
  b: Record<string, unknown>,
  machine = false,
) {
  const c = s.config;
  let key: string | undefined;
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
    if (
      role !== "Team Admin" &&
      !(manages(role) && ["sync", "suite"].includes(String(b.kind)))
    )
      throw new PolicyError("Insufficient permissions.", 403);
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
      case "member": {
        const name = text(b.name),
          email = text(b.email, 254).toLowerCase();
        check(
          /^\S+@[^@\s]+\.[^@\s]+$/.test(email) &&
            roles.some((r) => r === b.role),
        );
        check(
          !c.members.some((m) => m.email === email && m.id !== b.id),
          "Email already in use.",
        );
        const existing = c.members.find((m) => m.id === b.id);
        const fields = {
          name,
          email,
          role: b.role as Role,
          disabled: flag(b.disabled),
        };
        if (b.id) {
          check(existing);
          check(
            existing.email === email,
            "Remove and reinvite to change the email.",
          );
          Object.assign(existing, fields);
        } else {
          key = randomBytes(32).toString("base64url");
          c.members.push({
            ...fields,
            id: randomUUID(),
            joined: false,
            digest: digest(key),
          });
        }
        break;
      }
      case "remove":
      case "rotate": {
        const member = c.members.find((x) => x.id === b.id);
        check(member);
        if (b.kind === "remove")
          c.members = c.members.filter((x) => x !== member);
        else {
          key = randomBytes(32).toString("base64url");
          member.digest = digest(key);
          member.joined = false;
        }
        break;
      }
      default:
        throw new PolicyError("Unknown change.");
    }
  }
  await persist(s, machine ? c.revision : Number(b.revision));
  return { key, revision: c.revision };
}
