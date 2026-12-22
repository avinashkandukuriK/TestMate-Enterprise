import { timingSafeEqual } from "node:crypto";
import { withQueue } from "@/lib/database";
import { parseExecutionRequest, remoteTags } from "@/lib/execution-contract";
import { claim, enqueue, history, parseUpdate, update, validId } from "@/lib/queue";

export const runtime = "nodejs";

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  const operator = action === "enqueue" || action === "history";
  if (!operator && action !== "claim" && action !== "update") return reply({ error: "Unknown action" }, 404);
  const token = operator ? process.env.TESTMATE_OPERATOR_TOKEN : process.env.TESTMATE_RUNNER_TOKEN;
  if (!token || token.length < 32) return reply({ error: "Queue credentials are not configured." }, 503);
  const expected = Buffer.from("Bearer " + token);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return reply({ error: "Access denied. Check your token." }, 401);
  }

  let input: { id: string; data: ReturnType<typeof parseExecutionRequest> } | ReturnType<typeof parseUpdate> | undefined;
  try {
    if (action === "enqueue") {
      const body = await request.json();
      const data = parseExecutionRequest(body);
      if (!validId(body.id) || data.executionId.length > 80 || !remoteTags.includes(data.grep)) {
        return reply({ error: "Provide a run ID and a supported test tag." }, 400);
      }
      input = { id: body.id as string, data };
    } else if (action === "update") {
      input = parseUpdate(await request.json());
    }
  } catch {
    return reply({ error: "Invalid request data." }, 400);
  }

  try {
    return await withQueue(db => {
      if (action === "claim") return reply({ job: claim(db) });
      if (action === "history") return reply({ runs: history(db) });
      if (input && "data" in input) {
        const job = enqueue(db, input.id, input.data);
        return job ? reply(job, 202) : reply({ error: "Request already queued." }, 409);
      }
      if (input) {
        const job = update(db, input);
        return job ? reply(job) : reply({ error: "Lease expired or run already finished." }, 409);
      }
      return reply({ error: "Invalid action" }, 400);
    });
  } catch (error) {
    if (error instanceof Error) {
      const message = error.message.replace(/https?:[^\s]+/g, "[url]").replace(/vercel_blob_[^\s]+/gi, "[credential]");
      console.error("Queue storage failure", action, error.name, message.slice(0, 180));
    }
    return reply({ error: "Queue unavailable. Check the database connection." }, 503);
  }
}
