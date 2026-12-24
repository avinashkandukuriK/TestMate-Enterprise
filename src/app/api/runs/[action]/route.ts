import { authorize, modify, PolicyError, visible } from "@/lib/workspace-store";
import { blocked } from "@/lib/policy";
import { expire } from "@/lib/queue";
import { withQueue } from "@/lib/database";
import { timing } from "@/lib/timing";
import { parseExecutionRequest, remoteTags } from "@/lib/execution-contract";
import { checkGithub } from "@/lib/github-watch";
import {
  ping,
  agents,
  reportJob,
  finishReport,
  cancel,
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
  const machine = [
    "claim",
    "update",
    "publish",
    "heartbeat",
    "inventory",
  ].includes(action);
  if (
    !machine &&
    !["history", "enqueue", "cancel", "report", "settings"].includes(action)
  )
    return reply({ error: "Unknown action" }, 404);
  let access;
  try {
    access = await authorize(request, machine);
    if (access.preview && !["history", "report"].includes(action))
      return reply({ error: "Preview is read-only." }, 403);
    if (action === "report" && !access.allowed.includes("reports"))
      return reply({ error: "Report access denied." }, 403);
    if (action === "settings" || action === "inventory") {
      const body = await request.json();
      if (!body || typeof body !== "object")
        return reply({ error: "Invalid change" }, 400);
      return reply(
        await modify(
          access.snapshot,
          body,
          machine,
          access.raw,
          access.allowed,
        ),
      );
    }
  } catch (e) {
    return e instanceof PolicyError
      ? reply({ error: e.message }, e.status)
      : reply({ error: "Workspace unavailable." }, 503);
  }
  const { role, config, key } = access;
  const queue = <T>(
    fn: (db: ReturnType<typeof import("@/lib/queue").openQueue>) => T,
  ) =>
    withQueue((db) => {
      expire(db, Date.now(), config.days * 86400000);
      return fn(db);
    }, key);
  if (action === "cancel") {
    if (!access.allowed.includes("run"))
      return reply({ error: "Your role cannot cancel executions." }, 403);
    try {
      const { id } = await request.json();
      if (!validId(id)) return reply({ error: "Invalid ID" }, 400);
      const job = await queue((db) => cancel(db, id));
      if (!job) return reply({ error: "This run already finished." }, 409);
      if (config.github) void checkGithub();
      return reply(job);
    } catch {
      return reply({ error: "The run could not be cancelled." }, 503);
    }
  }
  if (action === "publish" || action === "report") {
    try {
      const { id, lease, html } = await request.json();
      if (!validId(id)) return reply({ error: "Invalid ID" }, 400);
      if (action === "report") {
        const row = await queue((db) =>
          db
            .prepare(
              "SELECT expires FROM runs WHERE id=? AND report='Available'",
            )
            .get(id),
        );
        if (!row || Number(row.expires) <= Date.now())
          return reply({ error: "Report expired or unavailable." }, 404);
        const data = await readReport(id, key);
        return data
          ? reply({ html: data })
          : reply({ error: "Report unavailable." }, 404);
      }
      if (!validId(lease)) return reply({ error: "Invalid lease" }, 400);
      const job = await queue((db) => reportJob(db, id, lease));
      if (!job) return reply({ error: "Invalid job" }, 409);
      const expires = html
        ? await saveReport(id, Number(job.created_at), html, config.days, key)
        : null;
      const saved = await queue((db) => finishReport(db, id, lease, expires));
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
  let agent:
    | {
        name: string;
        os: string;
        version: string;
        projects: string[];
        targets: boolean;
      }
    | undefined;
  let input:
    | { id: string; data: ReturnType<typeof parseExecutionRequest> }
    | ReturnType<typeof parseUpdate>
    | undefined;
  try {
    if (action === "heartbeat" || action === "claim" || action === "update") {
      const body = await request.json();
      if (
        body.agent &&
        typeof body.agent.name === "string" &&
        /^[\w.-]{1,64}$/.test(body.agent.name) &&
        typeof body.agent.os === "string"
      )
        agent = {
          name: body.agent.name,
          os: body.agent.os.slice(0, 40),
          version: String(body.agent.version || "").slice(0, 25),
          projects: Array.isArray(body.agent.projects)
            ? body.agent.projects
                .filter((p: unknown) => typeof p === "string" && p.length < 25)
                .slice(0, 8)
            : [],
          targets: body.agent.targets === true,
        };
      if (!agent && action !== "update")
        return reply({ error: "Named agent required." }, 400);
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
      const reason = blocked(config, data, role);
      if (reason) return reply({ error: reason }, 403);
      if (
        key !== "main" &&
        !config.inventory.some((t) => t.tags.includes(data.grep))
      )
        return reply(
          { error: "Register the runner and sync this suite first." },
          403,
        );
      input = { id: body.id as string, data };
    }
  } catch {
    return reply({ error: "Invalid request data." }, 400);
  }

  try {
    const response = await queue((db) => {
      const { idleWait, renew, offlineAfter } = timing();
      if (agent)
        ping(db, agent.name, agent.os, agent.version, agent.projects, renew);
      if (action === "heartbeat") return reply({ ok: true });
      if (action === "claim" && agent) {
        const sync = config.syncRequested;
        if (config.stopped.includes(agent.name))
          return reply({ job: null, sync, idleWait });
        return reply({
          job: claim(db, agent.name, agent.targets, agent.projects),
          sync,
          idleWait,
        });
      }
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
          offlineAfter,
          ...(cursor === Number.MAX_SAFE_INTEGER ||
          (cursor === undefined && detail === undefined)
            ? {
                workspace: visible(config, role),
                role,
                projectRole: access.name,
                projectKey: key,
              }
            : {}),
          now: Date.now(),
        });
      if (input && "data" in input) {
        const profile = config.profiles[input.data.environment];
        const job =
          enqueue(
            db,
            input.id,
            input.data,
            profile.url || profile.api
              ? JSON.stringify({ url: profile.url, api: profile.api })
              : null,
          ) ??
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
    if (input && "data" in input && input.data.place === "github")
      void checkGithub();
    return response;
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
