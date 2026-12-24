import { load, modify } from "./workspace-store";
import { init } from "./portfolio";
import { withQueue } from "./database";
import { expire } from "./queue";
import { saveReport } from "./reports";
import { tagOf, type Case } from "./policy";
import { githubClient, githubEnabled } from "./github";
import { syncGithub } from "./github-sync";

const day = 86400000;
const pause = 15000;

// Route handlers and the start-up hook are separate bundles in one process.
const shared = globalThis as typeof globalThis & {
  testmateGithub?: {
    timer?: NodeJS.Timeout;
    busy: boolean;
    again: boolean;
    cleaned: number;
  };
};
const state = (shared.testmateGithub ??= {
  busy: false,
  again: false,
  cleaned: 0,
});

async function saveInventory(key: string, cases: Case[]) {
  const snapshot = await load();
  const project = init(snapshot.config).projects.find((p) => p.key === key);
  const config = project?.settings ?? snapshot.config;
  // Every save makes open settings forms out of date, so save only real news.
  // A local runner that already keeps this list stays in charge of it.
  const asked = !config.synced || config.syncRequested > config.synced;
  const same =
    JSON.stringify(config.inventory) ===
    JSON.stringify(
      cases.map(({ name, tags, projects }) => ({
        name,
        tags: [...new Set(tags.map(tagOf))],
        projects: [...new Set(projects)],
      })),
    );
  if (asked || (config.source === "GitHub" && !same))
    await modify(
      snapshot,
      { kind: "inventory", source: "GitHub", cases },
      true,
      config as Parameters<typeof modify>[3],
      [],
    );
}

async function pass() {
  const { config } = await load();
  const { projects, limits } = init(config);
  const clean = Date.now() - state.cleaned > day / 4;
  if (clean) state.cleaned = Date.now();
  for (const project of projects) {
    const { key, repository, branch } = project;
    if (!githubEnabled(key) || !repository) continue;
    const days = Math.min((project.settings ?? config).days, limits.days);
    const client = githubClient(
      repository,
      branch,
      process.env.TESTMATE_GITHUB_TOKEN!,
    );
    await syncGithub({
      client,
      queue: (action) =>
        withQueue((db) => {
          expire(db, Date.now(), days * day);
          return action(db);
        }, key),
      saveReport: (id, created, html) =>
        saveReport(id, created, html, days, key),
      saveInventory: (cases) => saveInventory(key, cases),
    });
    // Tried again in six hours if it fails.
    if (clean)
      await client
        .clean(Date.now() - days * day)
        .catch((error) =>
          console.error("GitHub clean-up failed", error.message),
        );
  }
}

export async function checkGithub() {
  if (state.busy) {
    state.again = true;
    return;
  }
  state.busy = true;
  try {
    do {
      state.again = false;
      await pass();
    } while (state.again);
  } catch (error) {
    console.error("GitHub check failed", (error as Error).message);
  } finally {
    state.busy = false;
  }
}

export function watchGithub() {
  if (state.timer || process.env.VERCEL || !process.env.TESTMATE_GITHUB_TOKEN)
    return;
  state.timer = setInterval(() => void checkGithub(), pause);
  state.timer.unref();
  void checkGithub();
}
