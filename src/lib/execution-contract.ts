export const environments = ["qa", "uat", "stage", "prod"] as const;
export const browserProjects = ["all", "chromium", "firefox", "webkit", "mobile-chrome"] as const;

export type TestEnvironment = (typeof environments)[number];
export type BrowserProject = (typeof browserProjects)[number];

export interface ExecutionRequest {
  executionId: string;
  environment: TestEnvironment;
  project: BrowserProject;
  grep: string;
  workers: number;
  headless: boolean;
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
    command: `node ${args.join(" ")}`,
    args,
    env: {
      PORTAL_MODE: "true",
      PORTAL_EXECUTION_ID: request.executionId,
      TEST_ENV: request.environment,
      WORKERS: String(request.workers),
      HEADLESS: String(request.headless),
    },
    workingDirectory: "playwright-enterprise",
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
