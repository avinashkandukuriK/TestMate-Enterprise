import { randomBytes } from "node:crypto";
import {
  init,
  assigned,
  rights,
  defaultRules,
  states,
  grants,
  type Project,
  type Grant,
  type Directory,
} from "./portfolio";
import { standard } from "./policy";
import { environments } from "./execution-contract";
import {
  persist,
  publicUser,
  PolicyError,
  digest,
  type Snapshot,
  type Account,
} from "./workspace-store";

function requireValue(ok: unknown, message: string, status = 400): asserts ok {
  if (!ok) throw new PolicyError(message, status);
}
const text = (v: unknown, max = 100) => {
  requireValue(
    typeof v === "string" && v.trim().length <= max,
    "Invalid or too long value.",
  );
  return v.trim();
};
const amount = (n: unknown, max: number) => {
  requireValue(
    typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= max,
    "Choose a value within workspace limits.",
  );
  return n;
};
export async function portfolio(
  s: Snapshot,
  user: Account,
  session: { hash: string },
  b: Record<string, unknown>,
) {
  const c = s.config,
    { projects, rules, limits } = init(c),
    admin = user.role === "Team Admin";
  const accessible = projects.filter(
    (p) => p.status === "Active" && assigned(p, user),
  );
  if (b.kind === "directory") {
    const result: Directory = {
      revision: c.revision,
      limits,
      rules: admin ? rules : [],
      members: admin ? c.members.map(publicUser) : [],
      home: user.home || "",
      favorites: user.favorites || [],
      sessions: (user.sessions || []).map((t) => ({
        current: t.hash === session.hash,
        seen: t.seen,
        expires: Math.min(t.expires, t.seen + t.idle),
      })),
      projects: (admin ? projects : accessible).map((p) => {
        const { key, name, status, repository, description, branch } = p,
          config = p.settings ?? c,
          role = assigned(p, user);
        return {
          key,
          name,
          status,
          description,
          branch,
          repository,
          role,
          owner: admin ? p.owner : "",
          assignments: admin ? p.assignments : {},
          rights: rights(
            rules,
            role,
            key === "main" &&
              !Object.hasOwn(p.assignments, user.id) &&
              !!user.legacySuiteAccess,
          ),
          registered:
            !!p.runnerHash ||
            (key === "main" && !!process.env.TESTMATE_RUNNER_TOKEN),
          environments: environments.filter((e) => config.profiles[e].enabled),
          max: config.max,
          days: config.days,
          paused: config.paused,
        };
      }),
    };
    return result;
  }
  const p = projects.find((v) => v.key === b.key);
  if (b.kind === "preferences" || b.kind === "others") {
    if (b.kind === "others")
      user.sessions = user.sessions?.filter((v) => v.hash === session.hash);
    else {
      requireValue(p && accessible.includes(p), "Project unavailable.", 403);
      if (b.favorite === true)
        user.favorites = user.favorites?.includes(p.key)
          ? user.favorites.filter((k) => k !== p.key)
          : [...(user.favorites || []), p.key];
      else user.home = user.home === p.key ? "" : p.key;
    }
    await persist(s, c.revision, true);
    return {};
  }
  requireValue(admin, "Team Admin access required.", 403);
  requireValue(
    b.revision === c.revision,
    "Workspace changed. Refresh and retry.",
    409,
  );
  let credential: string | undefined;
  if (b.kind === "policies" || b.kind === "retention") {
    if (b.kind === "retention") limits.days = amount(b.days, 10);
    else {
      limits.max = amount(b.max, 8);
      requireValue(typeof b.paused === "boolean", "Invalid pause");
      limits.paused = b.paused;
    }
  } else if (b.kind === "rule") {
    const existing = rules.find((r) => r.name === b.name);
    if (b.restore === true) {
      const base = defaultRules().find((r) => r.name === b.name);
      requireValue(existing && base, "Only standard roles have defaults.");
      existing.grants = base.grants;
    } else {
      const name = text(b.name, 40);
      requireValue(
        /^[A-Za-z][A-Za-z0-9 _-]*$/.test(name) &&
          name.toLowerCase() !== "team admin",
        "Choose a valid project role name.",
      );
      requireValue(
        Array.isArray(b.grants) && b.grants.every((g) => grants.includes(g)),
        "Invalid permissions.",
      );
      const selection = [...new Set(b.grants)] as Grant[];
      if (b.create) {
        requireValue(
          !rules.some((r) => r.name.toLowerCase() === name.toLowerCase()),
          "Role already exists.",
        );
        rules.push({ name, grants: selection });
      } else {
        requireValue(existing, "Role missing.");
        existing.grants = selection;
      }
    }
  } else if (b.kind === "runner-key") {
    requireValue(p && p.status === "Active", "Activate the project first.");
    credential = randomBytes(32).toString("base64url");
    p.runnerHash = digest(credential);
  } else if (b.kind === "project") {
    const key = text(b.key, 24);
    requireValue(
      b.key === key &&
        /^[a-z][a-z0-9-]{1,23}$/.test(key) &&
        !["con", "prn", "aux", "nul", "com1", "lpt1"].includes(key) &&
        !/^(com|lpt)\d$/i.test(key),
      "Use 2–24 lowercase letters, digits or dashes, starting with a letter.",
    );
    requireValue(
      b.create ? !p : !!p,
      "Project key already exists or is unavailable.",
    );
    const name = text(b.name),
      branch = text(b.branch, 120),
      description = text(b.description, 300),
      repository = text(b.repository, 260),
      owner = text(b.owner);
    requireValue(
      name && states.some((v) => v === b.status),
      "Enter a name and status.",
    );
    requireValue(
      !projects.some(
        (v) => v.key !== key && v.name.toLowerCase() === name.toLowerCase(),
      ),
      "Project name is already in use.",
    );
    requireValue(
      (!repository && b.status === "Draft") ||
        /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(repository),
      "Enter the HTTPS GitHub repository URL without credentials.",
    );
    requireValue(branch && /^[\w./-]+$/.test(branch), "Enter a branch.");
    const assignments: Record<string, string> = {};
    requireValue(
      b.assignments && typeof b.assignments === "object",
      "Invalid assignments.",
    );
    for (const [id, value] of Object.entries(b.assignments)) {
      requireValue(
        c.members.some((m) => m.id === id) &&
          typeof value === "string" &&
          (!value || rules.some((r) => r.name === value)),
        "Select a current member and role.",
      );
      assignments[id] = value;
    }
    if (owner)
      requireValue(
        c.members.some(
          (m) =>
            m.id === owner &&
            !m.disabled &&
            (m.role === "Team Admin" ||
              (assignments[m.id] ?? (key === "main" ? m.role : ""))),
        ),
        "Assign project access to the owner.",
      );
    const project: Project = {
      key,
      name,
      repository,
      description,
      branch,
      status: b.status as Project["status"],
      owner,
      assignments,
      runnerHash: p?.runnerHash,
    };
    if (key !== "main") project.settings = p?.settings ?? standard();
    const config = project.settings ?? c;
    const selected = b.environments;
    requireValue(
      Array.isArray(selected) &&
        selected.length > 0 &&
        selected.every((e) => environments.includes(e)),
      "Enable at least one environment.",
    );
    for (const env of environments)
      config.profiles[env].enabled = selected.includes(env);
    if (
      !selected.includes(config.defaultEnv) ||
      config.profiles[config.defaultEnv].maintenance
    ) {
      const fallback = environments.find(
        (e) => config.profiles[e].enabled && !config.profiles[e].maintenance,
      );
      requireValue(fallback, "Enable an environment outside maintenance.");
      config.defaultEnv = fallback;
    }
    config.max = amount(b.max, 8);
    config.days = amount(b.days, 10);
    if (p) Object.assign(p, project);
    else projects.push(project);
  } else throw new PolicyError("Unknown workspace change.");
  await persist(s, c.revision);
  return { credential };
}
