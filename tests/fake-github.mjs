import { createServer } from "node:http";
import { deflateRawSync, gzipSync } from "node:zlib";

const files = {
  "report.html.gz": gzipSync("<html><body>GitHub report</body></html>"),
};
const sample = (status) => ({
  title: "Sign in",
  projectName: "chromium",
  status,
  durationMs: 40,
  retry: 0,
  testId: "a1",
  flaky: false,
});

// A minimal ZIP: local entries, the central directory and its end record.
export function zip(entries) {
  const body = [];
  const directory = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const data = deflateRawSync(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    body.push(local, Buffer.from(name), data);
    directory.push(central, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...body, ...directory, end]);
}

// Stands in for the parts of the GitHub API that the portal uses.
export async function fakeGithub() {
  const state = {
    mode: "ok", // ok, down, refused, or lost: starts the run but drops the answer
    runs: [],
    dispatched: [],
    url: "",
    close: () => {
      server.closeAllConnections();
      server.close();
    },
    move(id, status, conclusion = null, step = "pending") {
      const run = state.runs.find((r) => r.display_title.endsWith(id));
      Object.assign(run, { status, conclusion, step });
    },
    finish(id, status = "PASSED", change = {}) {
      state.move(id, "completed", status === "PASSED" ? "success" : "failure");
      const run = state.runs.find((r) => r.display_title.endsWith(id));
      run.results = zip({
        ...files,
        "result.json": JSON.stringify({
          version: 1,
          id,
          status,
          durationMs: 4100,
          tests: [sample(status)],
          report: true,
          inventory: null,
          ...change,
        }),
      });
    },
  };
  const server = createServer(async (req, res) => {
    let text = "";
    for await (const part of req) text += part;
    const send = (status, data) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(status === 204 ? undefined : JSON.stringify(data));
    };
    const { pathname, searchParams } = new URL(req.url, "http://localhost");
    const path = pathname.replace(/^\/repos\/[^/]+\/[^/]+\/actions/, "");
    if (state.mode === "down") return send(503, {});
    if (state.mode === "refused") return send(401, {});
    if (path.endsWith("/dispatches")) {
      const { inputs, ref } = JSON.parse(text);
      state.dispatched.push({ ...inputs, ref });
      const run = {
        id: 9000 + state.dispatched.length,
        display_title: "TestMate " + inputs.run_id,
        status: "queued",
        conclusion: null,
        created_at: new Date().toISOString(),
      };
      state.runs.push(run);
      if (state.mode === "lost") return req.socket.destroy();
      return send(200, { workflow_run_id: run.id });
    }
    if (path.endsWith("/workflows/testmate.yml/runs")) {
      const range = searchParams.get("created");
      const time = Date.parse(range.replace(/^[<>=]+/, ""));
      return send(200, {
        workflow_runs: state.runs.filter((r) =>
          range.startsWith("<")
            ? Date.parse(r.created_at) < time
            : Date.parse(r.created_at) >= time,
        ),
      });
    }
    const [, kind, id, action] = path.split("/");
    if (kind === "artifacts") {
      const run = state.runs.find((r) => r.id === Number(id));
      if (req.method === "DELETE") {
        delete run.results;
        return send(204);
      }
      res.writeHead(200, { "Content-Type": "application/zip" });
      return res.end(run.results);
    }
    const run = state.runs.find((r) => r.id === Number(id));
    if (!run) return send(404, {});
    if (req.method === "DELETE") {
      state.runs.splice(state.runs.indexOf(run), 1);
      return send(204);
    }
    if (action === "cancel") {
      if (run.status === "completed") return send(409, {});
      Object.assign(run, { status: "completed", conclusion: "cancelled" });
      return send(202, {});
    }
    if (action === "jobs")
      return send(200, {
        jobs: [
          {
            status: run.status,
            steps: [{ name: "Run tests", status: run.step }],
          },
        ],
      });
    if (action === "artifacts")
      return send(200, {
        artifacts: run.results
          ? [
              {
                id: run.id,
                name: "testmate-" + run.display_title.split(" ")[1],
                expired: false,
                size_in_bytes: run.results.length,
              },
            ]
          : [],
      });
    send(200, run);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  state.url = "http://127.0.0.1:" + server.address().port;
  return state;
}
