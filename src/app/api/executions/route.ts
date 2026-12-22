import {
  buildRunnerCommand,
  getArtifactContract,
  parseExecutionRequest,
} from "@/lib/execution-contract";

export const runtime = "nodejs";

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
      { status: 202 },
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof SyntaxError
            ? "Invalid JSON"
            : error instanceof Error
              ? error.message
              : "Invalid execution request",
      },
      { status: 400 },
    );
  }
}
