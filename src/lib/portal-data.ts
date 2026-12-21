import {
  Boxes,
  FileJson,
  Gauge,
  History,
  Layers3,
  MonitorCog,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface NavigationItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export const navigation: NavigationItem[] = [
  { label: "Dashboard", href: "/", icon: Gauge },
  { label: "Executions", href: "/executions", icon: History },
  { label: "Test Suites", href: "/test-suites", icon: Layers3 },
  { label: "Environments", href: "/environments", icon: MonitorCog },
  { label: "Artifacts", href: "/artifacts", icon: FileJson },
  { label: "Settings", href: "/settings", icon: Settings2 },
];

export const executionHistory = [
  {
    id: "runner-full",
    trigger: "Portal validation",
    env: "qa",
    project: "all projects",
    suite: "@reference",
    status: "Finished",
    result: "Passed",
    tests: "12 / 12",
    duration: "1.3m",
  },
  {
    id: "runner-smoke",
    trigger: "Runner smoke",
    env: "qa",
    project: "chromium",
    suite: "@reference",
    status: "Finished",
    result: "Passed",
    tests: "3 / 3",
    duration: "1.2m",
  },
  {
    id: "local-dev",
    trigger: "Manual request",
    env: "qa",
    project: "chromium",
    suite: "@smoke",
    status: "Staged",
    result: "Ready",
    tests: "queued",
    duration: "--",
  },
];

export const artifactChannels = [
  {
    label: "Realtime Events",
    path: "artifacts/realtime/events.jsonl",
    source: "portal reporter",
    status: "ready",
  },
  {
    label: "JSON Results",
    path: "artifacts/results/results.json",
    source: "Playwright JSON reporter",
    status: "ready",
  },
  {
    label: "HTML Report",
    path: "artifacts/playwright-report",
    source: "Playwright HTML reporter",
    status: "ready",
  },
  {
    label: "Trace Output",
    path: "artifacts/test-results",
    source: "traces, screenshots, videos",
    status: "ready",
  },
];

export const reportInputs = [
  { label: "Execution Runs", source: "events.jsonl", status: "ready" },
  { label: "Failure Categories", source: "events.jsonl", status: "ready" },
  { label: "Browser Matrix", source: "results.json", status: "ready" },
  { label: "Pass Rate Trend", source: "results history", status: "planned" },
  { label: "Duration Trend", source: "results history", status: "planned" },
  { label: "Flaky Candidates", source: "multi-run history", status: "planned" },
];

export const failureCategories = [
  "TEST_FAILURE",
  "CONFIGURATION_FAILURE",
  "ENVIRONMENT_FAILURE",
  "INFRASTRUCTURE_FAILURE",
  "UNKNOWN_FAILURE",
];

export const testSuites = [
  {
    tag: "@reference",
    name: "SauceDemo Reference",
    scope: "Public template baseline",
    cases: 12,
    defaultProject: "all projects",
    status: "active",
  },
  {
    tag: "@smoke",
    name: "Smoke Validation",
    scope: "Fast confidence checks",
    cases: 3,
    defaultProject: "chromium",
    status: "active",
  },
  {
    tag: "@portal",
    name: "Portal Contract",
    scope: "Reporter and runner contract",
    cases: 0,
    defaultProject: "chromium",
    status: "planned",
  },
];

export const environmentRows = [
  {
    name: "qa",
    appUrl: "https://www.saucedemo.com/",
    purpose: "default public reference app",
    secrets: "none required",
    status: "ready",
  },
  {
    name: "uat",
    appUrl: "not configured",
    purpose: "future client validation",
    secrets: "pending",
    status: "planned",
  },
  {
    name: "stage",
    appUrl: "not configured",
    purpose: "pre-production checks",
    secrets: "pending",
    status: "planned",
  },
  {
    name: "prod",
    appUrl: "not configured",
    purpose: "read-only monitoring",
    secrets: "pending",
    status: "planned",
  },
];

export const settingsRows = [
  {
    label: "Framework path",
    value: "Root of the playwright checkout",
    detail: "Runner commands execute from this working directory.",
  },
  {
    label: "Execution API",
    value: "POST /api/executions",
    detail: "Stages validated requests and returns runner command metadata.",
  },
  {
    label: "Deployment mode",
    value: "Git connected Vercel",
    detail: "Production updates come from Git pushes, not direct CLI deploys.",
  },
  {
    label: "Remote execution",
    value: "worker required",
    detail: "Vercel stages requests; an external worker should run Playwright.",
  },
];

export const summaryCards: Array<{ label: string; value: string; icon: LucideIcon; tone: "green" | "blue" | "amber" | "slate" }> = [
  { label: "Execution API", value: "online", icon: ShieldCheck, tone: "green" },
  { label: "Default Project", value: "chromium", icon: MonitorCog, tone: "blue" },
  { label: "Reporter", value: "JSONL", icon: FileJson, tone: "amber" },
  { label: "Framework", value: "linked", icon: Boxes, tone: "slate" },
];
