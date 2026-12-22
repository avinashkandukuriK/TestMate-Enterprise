import assert from "node:assert/strict";
import test from "node:test";
import { parseExecutionRequest, previewCommand, buildRunnerCommand } from "../src/lib/execution-contract.ts";

const request = {
  executionId: "demo-01", environment: "qa", project: "chromium",
  workers: 2, headless: true, grep: "@smoke|@reference",
};

test("keeps filters as one argument in the command and raw args", () => {
  const runner = buildRunnerCommand(parseExecutionRequest(request));
  assert.ok(runner.args.includes("--grep=@smoke|@reference"));
  assert.ok(runner.command.includes("'--grep=@smoke|@reference'"));
  assert.equal(previewCommand(request).command, runner.command);
});

test("all browsers omit the project flag", () => {
  assert.ok(!previewCommand({ ...request, project: "all" }).command.includes("--project"));
});

for (const changes of [
  { workers: true }, { workers: 9 }, { grep: "[" }, { grep: "a'b" },
  { executionId: "run 1" }, { project: "unknown" }, { headless: 1 },
]) {
  test("rejects " + JSON.stringify(changes), () => {
    const input = { ...request, ...changes };
    assert.throws(() => parseExecutionRequest(input));
    assert.equal(previewCommand(input).command, "");
  });
}

test("API jobs use the dedicated project", () => {
  const api = { ...request, project: "api", grep: "@api" };
  assert.ok(previewCommand(api).command.includes("--project=api"));
  assert.throws(() => parseExecutionRequest({ ...api, project: "chromium" }));
  assert.throws(() => parseExecutionRequest({ ...api, grep: "@ui" }));
});
