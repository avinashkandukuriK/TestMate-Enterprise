import { timingSafeEqual } from "node:crypto";
import { withQueue } from "@/lib/database";
import { parseExecutionRequest, remoteTags } from "@/lib/execution-contract";
import {
  ping,
  agents,
  reportJob,
  finishReport,
  claim,
  enqueue,
  history,
  historyPage,
  parseUpdate,
  update,
  validId,
} from "@/lib/queue";

import { saveReport, readReport } from "@/lib/reports";
export const runtime = "nodejs";

function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ action: string }> },
) {
  const { action } = await context.params;
  const operator =
    action === "enqueue" || action === "history" || action === "report";
  if (
    !operator &&
    action !== "claim" &&
    action !== "update" &&
    action !== "publish"
  )
    return reply({ error: "Unknown action" }, 404);
  const token = operator
    ? process.env.TESTMATE_OPERATOR_TOKEN
    : process.env.TESTMATE_RUNNER_TOKEN;
  if (!token || token.length < 32)
    return reply({ error: "Queue credentials are not configured." }, 503);
  const expected = Buffer.from("Bearer " + token);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return reply({ error: "Access denied. Check your token." }, 401);
  }

  if (action === "publish" || action === "report") {
    try {
      const { id, lease, html } = await request.json();
      if (!validId(id)) return reply({ error: "Invalid ID" }, 400);
      if (action === "report") {
        const row = await withQueue((db) =>
          db
            .prepare(
              "SELECT expires FROM runs WHERE id=? AND report='Available'",
            )
            .get(id),
        );
        if (!row || Number(row.expires) <= Date.now())
          return reply({ error: "Report expired or unavailable." }, 404);
        const data = await readReport(id);
        return data
          ? reply({ html: data })
          : reply({ error: "Report unavailable." }, 404);
      }
      if (!validId(lease)) return reply({ error: "Invalid lease" }, 400);
      const job = await withQueue((db) => reportJob(db, id, lease));
      if (!job) return reply({ error: "Invalid job" }, 409);
      const expires = html
        ? await saveReport(id, Number(job.created_at), html)
        : null;
      const saved = await withQueue((db) =>
        finishReport(db, id, lease, expires),
      );
      return saved
        ? reply(saved)
        : reply({ error: "Report already finalized." }, 409);
    } catch {
      return reply({ error: "Report storage unavailable." }, 503);
    }
  }
  let cursor: number | undefined;
  let detail: number | undefined;
  if (action === "history" && request.body) {
    try {
      const body = await request.json();
      if (Number.isSafeInteger(body.before)) cursor = body.before;
      if (Number.isSafeInteger(body.number)) detail = body.number;
    } catch {
      return reply({ error: "Invalid history request" }, 400);
    }
  }
  let agent: { name: string; os: string } | undefined;
  let input:
    | { id: string; data: ReturnType<typeof parseExecutionRequest> }
    | ReturnType<typeof parseUpdate>
    | undefined;
  try {
    if (action === "claim" || action === "update") {
      const body = await request.json();
      if (
        body.agent &&
        typeof body.agent.name === "string" &&
        /^[\w.-]{1,64}$/.test(body.agent.name) &&
        typeof body.agent.os === "string"
      )
        agent = { name: body.agent.name, os: body.agent.os.slice(0, 40) };
      if (action === "update") input = parseUpdate(body);
    } else if (action === "enqueue") {
      const body = await request.json();
      const data = parseExecutionRequest(body);
      if (
        !validId(body.id) ||
        data.executionId.length > 80 ||
        !remoteTags.includes(data.grep)
      ) {
        return reply(
          { error: "Provide a run ID and a supported test tag." },
          400,
        );
      }
      input = { id: body.id as string, data };
    }
  } catch {
    return reply({ error: "Invalid request data." }, 400);
  }

  try {
    return await withQueue((db) => {
      if (agent) ping(db, agent.name, agent.os);
      if (action === "claim") return reply({ job: claim(db, agent?.name) });
      if (action === "history")
        return reply({
          ...(detail !== undefined
            ? {
                runs: history(db, detail + 1, 1).filter(
                  (r) => r.number === detail,
                ),
              }
            : cursor !== undefined
              ? historyPage(db, cursor)
              : { runs: history(db) }),
          agents: agents(db),
          now: Date.now(),
        });
      if (input && "data" in input) {
        const job =
          enqueue(db, input.id, input.data) ??
          db
            .prepare("SELECT id,status FROM runs WHERE id=? AND request=?")
            .get(input.id, JSON.stringify(input.data));
        return job
          ? reply(job, 202)
          : reply({ error: "Request already queued." }, 409);
      }
      if (input) {
        const job = update(db, input);
        return job
          ? reply(job)
          : reply({ error: "Lease expired or run already finished." }, 409);
      }
      return reply({ error: "Invalid action" }, 400);
    });
  } catch (error) {
    if (error instanceof Error) {
      const message = error.message
        .replace(/https?:[^\s]+/g, "[url]")
        .replace(/vercel_blob_[^\s]+/gi, "[credential]");
      console.error(
        "Queue storage failure",
        action,
        error.name,
        message.slice(0, 180),
      );
    }
    return reply(
      { error: "Queue unavailable. Check the database connection." },
      503,
    );
  }
}
