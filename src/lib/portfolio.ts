import { roles, type Config, type Member } from "./policy";
export const actions = {
  run: "Run and rerun tests",
  reports: "Open Allure reports",
  suite: "Manage suites and sync",
  environment: "Manage environments",
  runner: "Manage runners",
  policy: "Configure project limits",
} as const;
export type Grant = keyof typeof actions;
export const grants = Object.keys(actions) as Grant[];
export type Rule = { name: string; grants: Grant[] };
export const projectRoles = ["Project Admin", ...roles.slice(1)];
export const defaultRules = (): Rule[] =>
  projectRoles.map((name) => ({
    name,
    grants:
      name === "Project Admin"
        ? [...grants]
        : name === "QA Lead"
          ? grants.filter((g) => g !== "policy")
          : name === "Viewer"
            ? ["reports"]
            : ["reports", "run"],
  }));
export const states = ["Active", "Paused", "Archived", "Draft"] as const;
export type Project = {
  key: string;
  name: string;
  description: string;
  repository: string;
  branch: string;
  owner: string;
  status: (typeof states)[number];
  assignments: Record<string, string>;
  settings?: Config;
  runnerHash?: string;
};
export type Summary = Omit<Project, "settings" | "runnerHash"> & {
  role: string;
  rights: Grant[];
  registered: boolean;
  max: number;
  days: number;
  environments: string[];
  paused: boolean;
};
export type Directory = {
  projects: Summary[];
  rules: Rule[];
  favorites: string[];
  home: string;
  revision: number;
  members: Member[];
  sessions: { current: boolean; seen: number; expires: number }[];
  limits: { max: number; days: number; paused: boolean };
};
export type Registry = {
  projects?: Project[];
  rules?: Rule[];
  caps?: Directory["limits"];
};
export function init(c: Registry & Config) {
  c.projects ??= [
    {
      key: "main",
      name: "Playwright",
      description: "Existing automation project",
      repository: "https://github.com/avinashkandukuriK/playwright",
      branch: "main",
      owner: "",
      status: "Active",
      assignments: {},
    },
  ];
  c.rules ??= defaultRules();
  c.caps ??= { max: 8, days: 10, paused: false };
  return { projects: c.projects, rules: c.rules, limits: c.caps };
}
export function assigned(p: Project, m: Member) {
  if (m.role === "Team Admin") return m.role;
  return p.assignments[m.id] ?? (p.key === "main" ? m.role : "");
}
export function rights(rules: Rule[], name: string, legacy = false): Grant[] {
  if (name === "Team Admin") return [...grants];
  const set = new Set(rules.find((r) => r.name === name)?.grants || []);
  if (name === "QA Engineer" && legacy) set.add("suite");
  return [...set];
}
export const projectUrl = (key: string, path = "/") =>
  "/projects/" + key + (path === "/" ? "/dashboard" : path);
