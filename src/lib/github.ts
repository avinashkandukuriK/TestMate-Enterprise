import { inflateRawSync } from "node:zlib";

const workflow = "testmate.yml";
const maxDownload = 8 * 1024 * 1024;

export type GithubRun = {
  id: number;
  status: string;
  conclusion: string | null;
  display_title: string;
  created_at: string;
};
type Job = {
  status: string;
  steps?: { name: string; status: string }[];
};
type Artifact = {
  id: number;
  name: string;
  expired: boolean;
  size_in_bytes: number;
};

export class GithubError extends Error {
  status: number;
  // True when GitHub certainly did not act on the request.
  refused: boolean;
  constructor(message: string, status: number, refused: boolean) {
    super(message);
    this.status = status;
    this.refused = refused;
  }
}

// Off on Vercel, where nothing can check on a run in the background.
export function githubEnabled(key: string, env = process.env) {
  return (
    !env.VERCEL &&
    !!env.TESTMATE_GITHUB_TOKEN &&
    (env.TESTMATE_GITHUB_PROJECTS || "main")
      .split(",")
      .some((name) => name.trim() === key)
  );
}

function explain(status: number, limited: boolean) {
  if (limited)
    return "GitHub is limiting requests for now. Try again in a few minutes.";
  if (status === 401)
    return "GitHub did not accept the key. It may have expired.";
  if (status === 403)
    return "The GitHub key needs Actions read and write permission.";
  if (status === 404)
    return "GitHub could not find the repository or its TestMate workflow. Check the key and merge the workflow first.";
  if (status === 422)
    return "GitHub rejected the run settings. Check the branch and the workflow version.";
  if (status >= 500) return "GitHub is unavailable right now.";
  return "GitHub refused the request (" + status + ").";
}

// The results file itself is unusable, so another download cannot help.
export class ResultsError extends Error {}

// Connection failures where the request cannot have reached GitHub.
const unsent = [
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
];

export function githubClient(
  repository: string,
  branch: string,
  token: string,
  api = process.env.TESTMATE_GITHUB_API || "https://api.github.com",
) {
  const name = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(
    repository,
  )?.[1];
  if (!name) throw new Error("Invalid GitHub repository");
  async function call(path: string, method = "GET", body?: object) {
    let response: Response;
    try {
      response = await fetch(api + "/repos/" + name + "/actions" + path, {
        method,
        headers: {
          Authorization: "Bearer " + token,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2026-03-10",
          "User-Agent": "testmate-portal",
        },
        body: body && JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      const code = ((error as Error).cause as { code?: string } | undefined)
        ?.code;
      throw new GithubError(
        "TestMate could not reach GitHub. Check the internet connection.",
        0,
        unsent.includes(code ?? ""),
      );
    }
    if (!response.ok) {
      const limited =
        response.status === 429 ||
        (response.status === 403 &&
          (response.headers.get("x-ratelimit-remaining") === "0" ||
            response.headers.has("retry-after")));
      await response.body?.cancel();
      throw new GithubError(
        explain(response.status, limited),
        response.status,
        response.status < 500,
      );
    }
    return response;
  }
  const json = async (path: string) => (await call(path)).json();
  const list = async (query: string): Promise<GithubRun[]> =>
    (
      await json(
        "/workflows/" +
          workflow +
          "/runs?event=workflow_dispatch&per_page=100&" +
          query,
      )
    ).workflow_runs;
  const title = (id: string) => "TestMate " + id;

  return {
    // Returns GitHub's run number, or null when it has to be looked up.
    async dispatch(inputs: Record<string, string>): Promise<number | null> {
      const response = await call(
        "/workflows/" + workflow + "/dispatches",
        "POST",
        { ref: branch, inputs },
      );
      const data = await response.json().catch(() => null);
      return Number.isSafeInteger(data?.workflow_run_id)
        ? data.workflow_run_id
        : null;
    },
    async find(id: string, since: number): Promise<number | null> {
      const from = new Date(since - 300000).toISOString().slice(0, 19) + "Z";
      const runs = await list("created=" + encodeURIComponent(">=" + from));
      return runs.find((run) => run.display_title === title(id))?.id ?? null;
    },
    run: (remote: number): Promise<GithubRun> => json("/runs/" + remote),
    async testing(remote: number) {
      const { jobs }: { jobs: Job[] } = await json("/runs/" + remote + "/jobs");
      return jobs.some((job) =>
        job.steps?.some(
          (step) =>
            step.name === "Run tests" &&
            ["in_progress", "completed"].includes(step.status),
        ),
      );
    },
    // Returns null when the run saved no results.
    async results(remote: number, id: string) {
      const { artifacts }: { artifacts: Artifact[] } = await json(
        "/runs/" + remote + "/artifacts?per_page=100",
      );
      const artifact = artifacts.find(
        (item) => item.name === "testmate-" + id && !item.expired,
      );
      if (!artifact) return null;
      if (artifact.size_in_bytes > maxDownload)
        throw new ResultsError("Results exceed the size limit");
      const response = await call("/artifacts/" + artifact.id + "/zip");
      return {
        artifact: artifact.id,
        files: unzip(await read(response), ["result.json", "report.html.gz"]),
      };
    },
    async removeResults(artifact: number) {
      await call("/artifacts/" + artifact, "DELETE");
    },
    // A finished run answers 409 and needs no cancelling.
    async cancel(remote: number) {
      try {
        await call("/runs/" + remote + "/cancel", "POST");
      } catch (error) {
        if (
          !(error instanceof GithubError) ||
          ![404, 409].includes(error.status)
        )
          throw error;
      }
    },
    // Deletes finished TestMate runs with their logs and files.
    async clean(before: number) {
      const until = new Date(before).toISOString().slice(0, 19) + "Z";
      const runs = await list("created=" + encodeURIComponent("<" + until));
      for (const run of runs)
        if (
          run.status === "completed" &&
          run.display_title.startsWith(title("")) &&
          Date.parse(run.created_at) < before
        )
          await call("/runs/" + run.id, "DELETE");
    },
  };
}
export type GithubClient = ReturnType<typeof githubClient>;

async function read(response: Response) {
  const reader = response.body!.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(parts);
    size += value.length;
    if (size > maxDownload) {
      await reader.cancel();
      throw new ResultsError("Results exceed the size limit");
    }
    parts.push(value);
  }
}

// Reads named files from a small ZIP. GitHub only serves artifacts as ZIP files.
export function unzip(data: Buffer, names: string[]) {
  try {
    return entries(data, names);
  } catch {
    throw new ResultsError("Invalid ZIP file");
  }
}

function entries(data: Buffer, names: string[]) {
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new ResultsError("Invalid ZIP file");
  const files = new Map<string, Buffer>();
  let at = data.readUInt32LE(end + 16);
  for (let count = data.readUInt16LE(end + 10); count > 0; count--) {
    if (data.readUInt32LE(at) !== 0x02014b50)
      throw new ResultsError("Invalid ZIP file");
    const method = data.readUInt16LE(at + 10);
    const packed = data.readUInt32LE(at + 20);
    const nameSize = data.readUInt16LE(at + 28);
    const name = data.toString("utf8", at + 46, at + 46 + nameSize);
    const local = data.readUInt32LE(at + 42);
    if (names.includes(name)) {
      if (method !== 0 && method !== 8)
        throw new ResultsError("Unsupported ZIP file");
      const start =
        local +
        30 +
        data.readUInt16LE(local + 26) +
        data.readUInt16LE(local + 28);
      const content = data.subarray(start, start + packed);
      files.set(
        name,
        method
          ? inflateRawSync(content, { maxOutputLength: maxDownload })
          : content,
      );
    }
    at +=
      46 + nameSize + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
  }
  return files;
}
