export const remoteTags = ["@reference", "@smoke", "@negative", "@web", "@ui", "@api", "@regression"];
export const environments = ["qa", "dev", "stage"] as const;
export const browserProjects = ["all", "chromium", "firefox", "webkit", "mobile-chrome", "api"] as const;

export type TestEnvironment = (typeof environments)[number];
export type BrowserProject = (typeof browserProjects)[number];

export interface ExecutionRequest {
  executionId: string;
  environment: TestEnvironment;
  project: BrowserProject;
  grep: string;
  workers: number;
  headless: boolean;
  // Leave out for a local runner.
  place?: "github" | "local";
}

export interface StagedExecution {
  executionId: string;
  status: "STAGED";
  receivedAt: string;
  request: ExecutionRequest;
  runner: {
    command: string;
    args: string[];
    env: Record<string, string>;
    workingDirectory: string;
  };
  artifacts: {
    events: string;
    results: string;
    htmlReport: string;
    testResults: string;
  };
}

export function buildRunnerCommand(request: ExecutionRequest): StagedExecution["runner"] {
  const args = [
    "runner/run-tests.cjs",
    "--portal",
    `--execution-id=${request.executionId}`,
    `--env=${request.environment}`,
    `--grep=${request.grep}`,
    `--workers=${request.workers}`,
    `--headless=${request.headless}`,
  ];

  if (request.project !== "all") {
    args.push(`--project=${request.project}`);
  }

  return {
    command: `node ${args.map(quoteArgument).join(" ")}`,
    args,
    env: {
      PORTAL_MODE: "true",
      PORTAL_EXECUTION_ID: request.executionId,
      TEST_ENV: request.environment,
      WORKERS: String(request.workers),
      HEADLESS: String(request.headless),
    },
    workingDirectory: ".",
  };
}

export function getArtifactContract(): StagedExecution["artifacts"] {
  return {
    events: "artifacts/realtime/events.jsonl",
    results: "artifacts/results/results.json",
    htmlReport: "artifacts/playwright-report",
    testResults: "artifacts/test-results",
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${field} is required`);
  }

  return value.trim();
}

function parseEnvironment(value: unknown): TestEnvironment {
  const environment = parseString(value, "environment");

  if (!environments.includes(environment as TestEnvironment)) {
    throw new Error("environment must be one of qa, dev, stage");
  }

  return environment as TestEnvironment;
}

function parseProject(value: unknown): BrowserProject {
  const project = parseString(value, "project");

  if (!browserProjects.includes(project as BrowserProject)) {
    throw new Error("project must be one of all, chromium, firefox, webkit, mobile-chrome, api");
  }

  return project as BrowserProject;
}

function parseWorkers(value: unknown): number {
  const workers = value;

  if (typeof workers !== "number" || !Number.isInteger(workers) || workers < 1 || workers > 8) {
    throw new Error("workers must be an integer between 1 and 8");
  }

  return workers;
}

function parseHeadless(value: unknown): boolean {
  if (typeof value !== "boolean") {
    throw new Error("headless must be true or false");
  }

  return value;
}

function parsePlace(value: unknown) {
  if (value !== undefined && value !== "github" && value !== "local") {
    throw new Error("place must be github or local");
  }

  return value;
}

export function parseExecutionRequest(body: unknown): ExecutionRequest {
  if (!isObject(body)) {
    throw new Error("request body must be an object");
  }

  const executionId = parseString(body.executionId, "executionId");
  if (!/^[a-zA-Z0-9_.-]+$/.test(executionId)) {
    throw new Error("Use letters, numbers, dots, underscores or hyphens for the execution ID.");
  }

  const project = parseProject(body.project);
  const grep = parseString(body.grep, "grep");
  if (grep === "@api" && project !== "api" && project !== "all") {
    throw new Error("Select the API project for @api tests.");
  }
  if (project === "api" && ["@web", "@ui", "@reference"].includes(grep)) {
    throw new Error("Select a browser for UI tests.");
  }
  if (/[\r\n\0'‘’‚‛]/u.test(grep)) {
    throw new Error("Use a single-line filter without single quotes.");
  }
  try {
    new RegExp(grep);
  } catch {
    throw new Error("Enter a valid regular expression for the suite filter.");
  }

  return {
    executionId,
    environment: parseEnvironment(body.environment),
    project,
    grep,
    workers: parseWorkers(body.workers),
    headless: parseHeadless(body.headless),
    ...(parsePlace(body.place) === "github" ? { place: "github" as const } : {}),
  };
}

// Display for PowerShell and POSIX shells. Runner integrations use the raw args array.
function quoteArgument(arg: string): string {
  return /^[a-zA-Z0-9_@=./-]+$/.test(arg) ? arg : "'" + arg + "'";
}

export function previewCommand(request: ExecutionRequest) {
  try {
    return { command: buildRunnerCommand(parseExecutionRequest(request)).command, error: null };
  } catch (error) {
    return { command: "", error: error instanceof Error ? error.message : "Invalid request" };
  }
}
