import { chromium, expect, request } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fakeGithub } from "./fake-github.mjs";

// Runs the built portal as its own process, so that it can really restart.
const dir = mkdtempSync(join(tmpdir(), "testmate-github-"));
const github = await fakeGithub();
const port = 3217;
const baseURL = "http://127.0.0.1:" + port;
const password = randomUUID();
const secret = randomUUID() + randomUUID();
const runner = randomUUID();
const email = "owner@example.com";
const env = {
  ...process.env,
  TESTMATE_LOCAL_DIR: dir,
  TESTMATE_ORIGIN: baseURL,
  TESTMATE_LOCAL_MAIL: "1",
  TESTMATE_ADMIN_EMAIL: email,
  TESTMATE_SETUP_SECRET: secret,
  TESTMATE_RUNNER_TOKEN: runner,
  TESTMATE_GITHUB_TOKEN: "sample-key",
  TESTMATE_GITHUB_API: github.url,
};
mkdirSync("test-results", { recursive: true });

let portal;
async function start() {
  portal = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(port),
    ],
    { env, stdio: ["ignore", "ignore", "inherit"] },
  );
  await expect
    .poll(
      () =>
        fetch(baseURL).then(
          (r) => r.ok,
          () => false,
        ),
      { timeout: 30000 },
    )
    .toBe(true);
}
async function stop() {
  const ended = new Promise((resolve) => portal.once("exit", resolve));
  portal.kill();
  await ended;
}

let browser;
let page;
try {
  await start();
  const api = await request.newContext({
    baseURL,
    extraHTTPHeaders: { Origin: baseURL },
  });
  const auth = async (action, data) => {
    const response = await api.post("/api/auth/" + action, { data });
    expect(response.status(), action).toBe(200);
    return response.json();
  };
  await auth("bootstrap", { secret });
  const box = join(dir, "outbox");
  const mail = JSON.parse(readFileSync(join(box, readdirSync(box)[0]), "utf8"));
  const ticket = mail.text.split("#activate=")[1].split("\n")[0];
  await auth("activate", { ticket, password, name: "Owner" });
  const machine = async (action, data, status = 200) => {
    const response = await api.post("/api/runs/" + action, {
      headers: { Authorization: "Bearer " + runner },
      data,
    });
    expect(response.status(), action).toBe(status);
    return response.json();
  };

  browser = await chromium.launch();
  page = await browser.newPage({
    baseURL,
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(9000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const place = (name) =>
    page.getByRole("radio", { name: new RegExp("^" + name) });
  const head = page.locator(".detailHead");
  const slow = { timeout: 40000 };
  const snap = async (name) => {
    await page.screenshot({
      path: "test-results/github-" + name + ".png",
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
  };
  const submit = async (name, action = "Run tests on GitHub") => {
    await button("New execution").click();
    await page.getByLabel("Execution name").fill(name);
    await button(action).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    return page.url().split("/").pop();
  };

  await page.goto("/");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button("Sign in").click();

  // GitHub is the default, and the browser cannot be shown there.
  await button("New execution").click();
  await expect(place("GitHub")).toBeChecked();
  await expect(page.getByRole("switch")).toHaveCount(0);
  await snap("form");
  await place("Local").check();
  await expect(button("Run tests locally")).toBeEnabled();
  await expect(page.getByRole("switch")).toBeVisible();
  await button("Close").click();

  // The portal restarts during the run and still collects the results.
  const passed = await submit("passes-on-github");
  await expect(page.locator(".progress .now")).toContainText("Sent to GitHub");
  await expect.poll(() => github.dispatched.length).toBe(1);
  github.move(passed, "in_progress", null, "in_progress");
  await expect(page.locator(".progress .now")).toContainText(
    "Running tests",
    slow,
  );
  await snap("running");
  await stop();
  github.finish(passed);
  await start();
  await page.reload();
  await expect(head).toContainText("passed", slow);
  await expect(page.locator(".progress")).toHaveCount(0);
  await expect(page.getByText("View on GitHub")).toHaveAttribute(
    "href",
    "https://github.com/avinashkandukuriK/playwright/actions/runs/9001",
  );
  const popup = page.waitForEvent("popup");
  await page.getByText("View Allure report").first().click();
  const report = await popup;
  await expect(report.frameLocator("iframe").locator("body")).toContainText(
    "GitHub report",
  );
  await report.close();

  const failed = await submit("fails-on-github");
  await expect.poll(() => github.dispatched.length).toBe(2);
  github.finish(failed, "FAILED");
  await expect(head).toContainText("failed", slow);

  await submit("cancelled-run");
  await expect.poll(() => github.dispatched.length).toBe(3);
  await button("Cancel run").click();
  await expect(head).toContainText("cancelled");
  await expect.poll(() => github.runs[2].conclusion, slow).toBe("cancelled");

  // No automatic switch: the person decides to use the local runner.
  github.mode = "refused";
  await submit("github-refuses");
  await expect(head).toContainText("could not start", slow);
  await snap("could-not-start");
  const agent = { name: "local-agent", os: "Windows", targets: true };
  expect((await machine("claim", { agent })).job).toBeNull();
  await page.setViewportSize({ width: 375, height: 812 });
  await snap("could-not-start-phone");
  await button("Run locally").click();
  await expect(page.locator(".progress .now")).toContainText(
    "Waiting for the local runner",
  );
  const { job } = await machine("claim", { agent });
  expect(job.request.executionId).toBe("github-refuses");
  await button("Refresh").click();
  await expect(page.locator(".progress .now")).toContainText("Running tests");
  await snap("local-phone");
  await button("Cancel run").click();
  await expect(head).toContainText("cancelled");
  const progress = {
    ...job,
    agent,
    status: "RUNNING",
    tests: [],
    durationMs: 9,
  };
  await machine("update", progress, 409);
  await page.goto("/projects/main/executions");
  await expect(page.getByText("passes-on-github")).toBeVisible();
  await snap("history-phone");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await snap("history");
  // Leave some room, because fonts differ between computers.
  const spare = await page.locator(".historyTable").evaluate((box) => {
    const table = box.querySelector("table");
    table.style.width = "min-content";
    const room = box.clientWidth - table.offsetWidth;
    table.style.width = "";
    return room;
  });
  expect(spare).toBeGreaterThan(20);

  // An environment that GitHub cannot reach.
  await page.goto("/projects/main/environments");
  await page
    .locator("section")
    .filter({ hasText: "Quality assurance" })
    .getByText("Edit", { exact: true })
    .click();
  await page.getByLabel("Local only").check();
  await snap("environment");
  await button("Save changes").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button("New execution").click();
  await expect(place("GitHub")).toBeDisabled();
  await expect(place("Local")).toBeChecked();
  await page.setViewportSize({ width: 375, height: 812 });
  // The options stay readable on a phone.
  expect((await place("Local").boundingBox()).width).toBeLessThan(30);
  await snap("local-only-phone");
  await auth("login", { email, password });
  const { id } = (await auth("session", {})).user;
  const refused = await api.post("/api/runs/enqueue", {
    headers: { "x-testmate-user": id },
    data: { ...job.request, place: "github", id: randomUUID() },
  });
  expect(refused.status()).toBe(403);
  expect(errors).toEqual([]);
  console.log("GitHub and local runs passed on desktop and mobile");
} catch (error) {
  await page?.screenshot({ path: "test-results/error.png", fullPage: true });
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await browser?.close();
  portal?.kill();
  github.close();
  rmSync(dir, { recursive: true, force: true });
}
