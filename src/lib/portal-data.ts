import {
  Gauge,
  History,
  Layers3,
  Server,
  Monitor,
  Settings2,
} from "lucide-react";
import {
  browserProjects,
  environments,
  remoteTags,
  type ExecutionRequest,
  type BrowserProject,
} from "./execution-contract";

export const navigation = [
  { label: "Dashboard", href: "/", icon: Gauge },
  { label: "Executions", href: "/executions", icon: History },
  { label: "Test Suites", href: "/test-suites", icon: Layers3 },
  { label: "Environments", href: "/environments", icon: Server },
  { label: "Runners", href: "/runners", icon: Monitor },
  { label: "Settings", href: "/settings", icon: Settings2 },
];

export const projects: Record<BrowserProject, string> = {
  chromium: "Chromium",
  firefox: "Firefox",
  webkit: "WebKit",
  "mobile-chrome": "Mobile Chrome",
  api: "API only",
  all: "All matching browsers and API",
};
export const profiles = {
  qa: "Quality assurance",
  dev: "Development",
  stage: "Staging",
};
const catalog: Record<string, [string, string, BrowserProject]> = {
  "@reference": [
    "SauceDemo",
    "Sign-in, locked accounts and checkout on the reference site.",
    "chromium",
  ],
  "@smoke": [
    "Smoke",
    "Check essential sign-in, checkout and API staging paths.",
    "all",
  ],
  "@negative": [
    "Negative cases",
    "Check blocked sign-ins, invalid inputs and network failures.",
    "all",
  ],
  "@web": [
    "Web reference",
    "Exercise the SauceDemo browser scenarios.",
    "chromium",
  ],
  "@ui": [
    "User interface",
    "Run browser scenarios including the local catalog.",
    "chromium",
  ],
  "@api": [
    "API contracts",
    "Check catalog and portal requests without launching a browser.",
    "api",
  ],
  "@regression": [
    "Regression",
    "Run all tagged UI, API and checkout scenarios.",
    "all",
  ],
};
export const suites = remoteTags.map((tag) => {
  const [name, description, project] = catalog[tag];
  return { tag, name, description, project };
});
export const initial: ExecutionRequest = {
  executionId: "reference",
  environment: "qa",
  project: "chromium",
  grep: "@reference",
  headless: true,
  workers: 2,
};
export function compatible(tag: string, project: BrowserProject) {
  if (tag === "@api") return project === "api" || project === "all";
  return (
    project !== "api" || ["@regression", "@smoke", "@negative"].includes(tag)
  );
}
export function setSuite(
  request: ExecutionRequest,
  tag: string,
): ExecutionRequest {
  return {
    ...request,
    grep: tag,
    project:
      tag === "@api"
        ? "api"
        : compatible(tag, request.project)
          ? request.project
          : "chromium",
  };
}
export function setProject(
  request: ExecutionRequest,
  project: BrowserProject,
): ExecutionRequest {
  return {
    ...request,
    project,
    grep: compatible(request.grep, project)
      ? request.grep
      : project === "api"
        ? "@api"
        : "@reference",
  };
}
export const preferenceKey = "testmate.defaults.v1";
export function loadDefaults(id: string): ExecutionRequest {
  try {
    const data = JSON.parse(localStorage.getItem(preferenceKey + id) || "null");
    if (
      data &&
      browserProjects.includes(data.project) &&
      environments.includes(data.environment) &&
      remoteTags.includes(data.grep) &&
      compatible(data.grep, data.project) &&
      Number.isInteger(data.workers) &&
      data.workers >= 1 &&
      data.workers <= 8 &&
      typeof data.headless === "boolean"
    ) {
      const { environment, project, grep, workers, headless } = data;
      return {
        environment,
        project,
        grep,
        workers,
        headless,
        executionId: grep.slice(1),
      };
    }
  } catch {
    /* Browser storage may be unavailable. */
  }
  return initial;
}
