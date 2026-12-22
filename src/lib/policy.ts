import {
  browserProjects,
  environments,
  remoteTags,
  type ExecutionRequest,
  type TestEnvironment,
  type BrowserProject,
} from "./execution-contract";
export const roles = [
  "Team Admin",
  "QA Lead",
  "QA Engineer",
  "Developer",
  "Viewer",
] as const;
export type Role = (typeof roles)[number];
export type Member = {
  id: string;
  name: string;
  email: string;
  role: Role;
  disabled: boolean;
  joined: boolean;
  lastLogin?: number;
  invitedUntil?: number;
  legacySuiteAccess?: boolean;
};
export const browsers = browserProjects.filter(
  (p) => p !== "api" && p !== "all",
);
export type Profile = {
  enabled: boolean;
  maintenance: boolean;
  mode: "Both" | "API" | "UI";
  max: number;
  browsers: BrowserProject[];
  url: string;
  api: string;
};
export type Case = { name: string; tags: string[]; projects: string[] };
export type Config = {
  scoped?: boolean;
  rights?: import("./portfolio").Grant[];
  revision: number;
  paused: boolean;
  max: number;
  days: number;
  defaultEnv: TestEnvironment;
  profiles: Record<TestEnvironment, Profile>;
  disabled: string[];
  stopped: string[];
  members: Member[];
  inventory: Case[];
  synced: number;
  syncRequested: number;
  source: string;
};
export function standard(): Config {
  const profile = (): Profile => ({
    enabled: true,
    maintenance: false,
    mode: "Both",
    max: 8,
    browsers: [...browsers],
    url: "",
    api: "",
  });
  return {
    revision: 0,
    paused: false,
    max: 8,
    days: 10,
    defaultEnv: "qa",
    profiles: { qa: profile(), dev: profile(), stage: profile() },
    disabled: [],
    stopped: [],
    members: [],
    inventory: [],
    synced: 0,
    syncRequested: 0,
    source: "",
  };
}
export const active = (e: Profile) => e.enabled && !e.maintenance;
export const tagOf = (tag: string) => (tag === "@web" ? "@reference" : tag);
export const kind = (tag: string) =>
  tag === "@api"
    ? "API"
    : ["@web", "@ui", "@reference"].includes(tag)
      ? "UI"
      : "Combined";
export const suiteAvailable = (c: Config, tag: string) =>
  !c.disabled.includes(tagOf(tag)) &&
  (!c.scoped || c.inventory.some((t) => t.tags.includes(tag)));
export function allowed(
  c: Config,
  env: TestEnvironment,
  tag: string,
  p: BrowserProject,
) {
  const e = c.profiles[env],
    type = kind(tag);
  if (!active(e) || !suiteAvailable(c, tag)) return false;
  if (p === "api" || tag === "@api")
    return type !== "UI" && e.mode !== "UI" && (p === "api" || p === "all");
  if (e.mode === "API") return false;
  if (p === "all")
    return (
      (type === "UI" || e.mode === "Both") &&
      browsers.every((b) => e.browsers.includes(b))
    );
  return e.browsers.includes(p);
}
export function choices(c: Config, env: TestEnvironment, tag: string) {
  return browserProjects.filter(
    (p) => allowed(c, env, tag, p) && !(tag === "@api" && p === "all"),
  );
}
export function limit(c: Config, env: TestEnvironment) {
  return Math.min(c.max, c.profiles[env].max);
}
export function normalize(c: Config, v: ExecutionRequest) {
  const environment = active(c.profiles[v.environment])
    ? v.environment
    : c.defaultEnv;
  const tags = remoteTags.filter((t) => choices(c, environment, t).length);
  const grep = tags.includes(tagOf(v.grep)) ? tagOf(v.grep) : tags[0] || v.grep;
  const projects = choices(c, environment, grep);
  const project = projects.includes(v.project)
    ? v.project
    : projects[0] || v.project;
  return {
    ...v,
    environment,
    grep,
    project,
    workers: Math.min(v.workers, limit(c, environment)),
  };
}
export function blocked(c: Config, v: ExecutionRequest, role: Role) {
  if (c.rights ? !c.rights.includes("run") : role === "Viewer")
    return "Viewers cannot submit executions.";
  if (c.paused) return "New executions are paused.";
  if (!active(c.profiles[v.environment]))
    return "Environment disabled or under maintenance.";
  if (!suiteAvailable(c, v.grep)) return "This suite is disabled.";
  if (!allowed(c, v.environment, v.grep, v.project))
    return "This project or test type is not permitted in the environment.";
  if (v.workers > limit(c, v.environment)) return "Worker limit exceeded.";
  return "";
}
export const leads = (role: Role) =>
  role === "Team Admin" || role === "QA Lead";
export const manages = (role: Role, legacy = false) =>
  leads(role) || (role === "QA Engineer" && legacy);
export const isEnv = (v: unknown): v is TestEnvironment =>
  environments.some((e) => e === v);
