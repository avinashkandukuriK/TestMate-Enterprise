import {
  browserProjects,
  buildRunnerCommand,
  environments,
  getArtifactContract,
  type BrowserProject,
  type ExecutionRequest,
  type TestEnvironment,
} from "@/lib/execution-contract";

export const runtime = "nodejs";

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
    throw new Error("environment must be one of qa, uat, stage, prod");
  }

  return environment as TestEnvironment;
}

function parseProject(value: unknown): BrowserProject {
  const project = parseString(value, "project");

  if (!browserProjects.includes(project as BrowserProject)) {
    throw new Error("project must be one of all, chromium, firefox, webkit, mobile-chrome");
  }

  return project as BrowserProject;
}

function parseWorkers(value: unknown): number {
  const workers = Number(value);

  if (!Number.isInteger(workers) || workers < 1 || workers > 8) {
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

function parseExecutionRequest(body: unknown): ExecutionRequest {
  if (!isObject(body)) {
    throw new Error("request body must be an object");
  }

  return {
    executionId: parseString(body.executionId, "executionId"),
    environment: parseEnvironment(body.environment),
    project: parseProject(body.project),
    grep: parseString(body.grep, "grep"),
    workers: parseWorkers(body.workers),
    headless: parseHeadless(body.headless),
  };
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const executionRequest = parseExecutionRequest(body);

    return Response.json(
      {
        executionId: executionRequest.executionId,
        status: "STAGED",
        receivedAt: new Date().toISOString(),
        request: executionRequest,
        runner: buildRunnerCommand(executionRequest),
        artifacts: getArtifactContract(),
      },
      { status: 202 }
    );
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : "Invalid execution request",
      },
      { status: 400 }
    );
  }
}
