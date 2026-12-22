import { gzipSync } from "node:zlib";
import { readFileSync, readdirSync } from "node:fs";
import { chromium, expect, request } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import next from "next";

const dir = mkdtempSync(join(tmpdir(), "testmate-ui-"));
process.env.TESTMATE_LOCAL_DIR = dir;
const password = randomUUID();
const setup = (process.env.TESTMATE_SETUP_SECRET = randomUUID());
process.env.TESTMATE_ADMIN_EMAIL = "owner@example.com";
process.env.TESTMATE_LOCAL_MAIL = "1";
const runner = (process.env.TESTMATE_RUNNER_TOKEN = randomUUID());
if (process.env.VERCEL)
  throw new Error("Only run against the local test queue");
mkdirSync("test-results", { recursive: true });
const app = next({ dev: false, hostname: "127.0.0.1" });
const server = createServer(app.getRequestHandler());
let browser;
try {
  await app.prepare();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseURL = "http://127.0.0.1:" + server.address().port;
  process.env.TESTMATE_ORIGIN = baseURL;
  browser = await chromium.launch();
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 960 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.setDefaultTimeout(9000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const label = (name) =>
    [
      "Environment",
      "Test suite",
      "Project",
      "Parallel workers",
      "Execution",
      "Filter by status",
    ].includes(name)
      ? page.getByRole("combobox", { name, exact: true })
      : page.getByLabel(name, { exact: true });
  const go = async (name, title = name) => {
    if (await button("Navigation menu").isVisible())
      await button("Navigation menu").click();
    await page.getByRole("navigation").getByText(name, { exact: true }).click();
    await expect(
      page.getByRole("heading", { name: title, level: 1 }),
    ).toBeVisible();
  };
  const snap = async (name) => {
    await page.screenshot({
      path: "test-results/" + name + ".png",
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
  };
  async function client(email) {
    const api = await request.newContext({
      baseURL,
      extraHTTPHeaders: { Origin: baseURL },
    });
    return { email, api, id: "" };
  }
  async function api(c, action, data = {}, status = 200) {
    const r = await c.api.post("/api/auth/" + action, {
      headers: { "x-testmate-user": c.id },
      data,
    });
    const result = await r.json();
    if (r.status() !== status)
      throw Error(action + " " + r.status() + " " + result.error);
    return result;
  }
  const mail = (email, purpose = "activate") => {
    const box = join(dir, "outbox");
    return readdirSync(box)
      .sort()
      .reverse()
      .map((f) => JSON.parse(readFileSync(join(box, f), "utf8")))
      .find((m) => m.to === email && m.text.includes("#" + purpose + "="))
      ?.text.split("#" + purpose + "=")[1]
      .split("\n")[0];
  };
  async function sign(c, p = password) {
    await api(c, "login", { email: c.email, password: p });
    c.id = (await api(c, "session")).user.id;
  }
  async function auth(c, p = password) {
    await label("Email address").fill(c.email);
    await label("Password").fill(p);
    await button("Sign in").click();
  }
  const admin = await client(process.env.TESTMATE_ADMIN_EMAIL);
  const operator = await client("developer@example.com");
  const invite = async (c, role) => {
    const res = await admin.api.post("/api/runs/history", {
      data: {},
      headers: { "x-testmate-user": admin.id },
    });
    const { workspace } = await res.json();
    await api(admin, "invite", {
      revision: workspace.revision,
      email: c.email,
      role,
    });
    await api(c, "activate", {
      ticket: mail(c.email),
      password,
      name: "Test " + role,
    });
    await sign(c);
  };
  try {
    await api(admin, "bootstrap", { secret: "wrong" }, 403);
    await api(admin, "bootstrap", { secret: setup });
    const first = mail(admin.email);
    await page.goto("/#activate=" + first);
    await label("Display name").fill("Owner");
    await label("New password").fill(password);
    await label("Confirm password").fill(password);
    await button("Activate account").click();
    await expect(button("Sign in")).toBeVisible();
    await api(admin, "bootstrap", { secret: setup }, 403);
    await api(
      admin,
      "activate",
      { ticket: first, password, name: "Owner" },
      400,
    );
    await sign(admin);
    await invite(operator, "Developer");
    await page.reload();
    await expect(button("Sign in")).toBeVisible();
    await snap("login");
    await auth(operator, "bad-password");
    await expect(page.locator("main").getByRole("alert")).toContainText(
      "couldn't",
    );
    await auth(operator);
    await expect(button("Sign out")).toBeVisible();
    await button("Personal preferences").first().click();
    await page
      .getByRole("dialog")
      .getByRole("combobox", { name: "Environment", exact: true })
      .selectOption("dev");
    await label("Parallel workers").selectOption("3");
    await page.getByRole("switch").uncheck();
    await button("Save defaults").click();
    await page.reload();
    await button("Personal preferences").first().click();
    await expect(
      page
        .getByRole("dialog")
        .getByRole("combobox", { name: "Environment", exact: true }),
    ).toHaveValue("dev");
    await button("Restore defaults").click();
    await button("Close").click();

    await go("Test Suites", "Test suites");
    await button("Run API contracts").click();
    await expect(page.getByRole("switch")).toHaveCount(0);
    await button("Close").click();
    await go("Environments");
    await button("Run on STAGE").click();
    await expect(
      page
        .getByRole("dialog")
        .getByRole("combobox", { name: "Environment", exact: true }),
    ).toHaveValue("stage");
    await label("Test suite").selectOption("@api");
    await label("Execution name").fill("invalid label");
    await expect(button("Run tests")).toBeDisabled();
    await label("Execution name").fill("catalog-check");
    await page.getByText("Run from the command line").click();
    await button("Copy test command").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      "--project=api",
    );
    await button("Run tests").click();
    await expect(
      page.getByRole("heading", { name: "catalog-check" }),
    ).toBeVisible();
    const post = async (action, data = {}, token = runner, expected = 200) => {
      const response = await (token.api || context.request).post(
        "/api/runs/" + action,
        {
          headers: token.api
            ? { "x-testmate-user": token.id }
            : { Authorization: "Bearer " + token },
          data,
        },
      );
      expect(response.status()).toBe(expected);
      return response.json();
    };
    const agent = { name: "local-agent", os: "Windows" };
    const { job } = await post("claim", { agent });
    expect(job.request).toMatchObject({
      project: "api",
      environment: "stage",
      grep: "@api",
      workers: 2,
    });
    await button("Refresh").click();
    await expect(page.locator(".detailHead")).toContainText("running");
    const tests = Array.from({ length: 20 }, (_, i) => ({
      testId: String(i),
      title: "Catalog validation " + (i + 1),
      status: i === 9 ? "FAILED" : i === 19 ? "SKIPPED" : "PASSED",
      projectName: "api",
      durationMs: 120 + i * 4,
      retry: 0,
      flaky: false,
    }));
    await post("update", {
      ...job,
      agent,
      status: "FAILED",
      durationMs: 4012,
      tests,
      generating: true,
    });
    await post("report", { id: job.id }, runner, 401);
    await post("publish", { ...job, lease: randomUUID() }, runner, 409);
    const html = gzipSync(
      process.env.TEST_REPORT
        ? readFileSync(process.env.TEST_REPORT)
        : "<html><head></head><body>Allure sample</body></html>",
    ).toString("base64");
    await post("publish", { ...job, html });
    await expect(page.locator(".detailHead")).toContainText("failed", {
      timeout: 15000,
    });
    await button("Test results").click();
    await expect(page.locator(".caseDetails")).toHaveCount(5);
    await expect(page.locator(".caseDetails").first()).toContainText(
      "Catalog validation 10",
    );
    await button("Next").click();
    await expect(page.locator(".pager")).toContainText("6–10");
    await button("Previous").click();
    await label("Search tests").fill("validation 16");
    await expect(page.locator(".caseDetails")).toHaveCount(1);
    await button("Reset").click();
    await label("Test status").selectOption("Failed");
    await page.locator(".caseDetails summary").first().click();
    await snap("phase-results");
    await button("Reports").click();
    const popup = page.waitForEvent("popup");
    await page
      .locator("section")
      .getByText("View Allure report")
      .last()
      .click();
    const report = await popup;
    await expect(report.frameLocator("iframe").locator("body")).toContainText(
      process.env.TEST_REPORT ? "FW-006" : "Allure sample",
      { timeout: 15000 },
    );
    await report.close();
    for (const action of ["Download JSON", "Download CSV", "Download HTML"]) {
      const download = page.waitForEvent("download");
      await button(action).click();
      await download;
    }
    await button("Run again").click();
    await expect(label("Execution name")).toHaveValue("catalog-check");
    await button("Close").click();
    await go("Runners");
    await expect(page.getByText("Online", { exact: true })).toBeVisible();
    await button("Setup guide").click();
    await button("Copy agent command").click();
    await button("Close").click();
    await go("Dashboard");
    await snap("phase-dashboard");
    await go("Executions");
    await snap("phase-executions");
    await label("Search executions").fill("missing");
    await expect(page.getByText("No matching executions.")).toBeVisible();
    await button("Reset").click();
    await page.getByText("catalog-check", { exact: true }).click();
    await expect(page.locator("h1")).toHaveText("catalog-check");
    for (const width of [768, 375]) {
      await page.setViewportSize({ width, height: 812 });
      await button("Test results").click();
      await snap("results-" + width);
      for (const name of [
        "Dashboard",
        "Executions",
        "Test Suites",
        "Environments",
        "Runners",
        "Settings",
      ]) {
        await go(name, name === "Test Suites" ? "Test suites" : name);
        await snap(width + "-" + name.replace(" ", "-"));
      }
      await go("Executions");
      await page.getByText("catalog-check", { exact: true }).click();
    }
    await button("Sign out").click();
    await expect(button("Sign in")).toBeVisible();
    await snap("login-mobile");
    expect(
      await page.evaluate(() => JSON.stringify(localStorage)),
    ).not.toContain(password);
    await page.setViewportSize({ width: 1440, height: 950 });
    const settings = async (change, token = admin, status = 200) => {
      const { workspace } = await post("history", {}, admin);
      return post(
        "settings",
        { revision: workspace.revision, ...change },
        token,
        status,
      );
    };
    const run = { ...job.request, id: randomUUID() };
    const policy = { kind: "policies", paused: true, max: 2 };
    await settings(policy, operator, 403);
    await settings(policy);
    await post("enqueue", run, operator, 403);
    await settings({ ...policy, paused: false });
    await post("enqueue", { ...run, workers: 3 }, operator, 403);
    const person = {
      name: "Sample tester",
      email: "sample@example.com",
      role: "Viewer",
      disabled: false,
      kind: "member",
    };
    const key = await client(person.email);
    await invite(key, person.role);
    await post("history", {}, randomUUID(), 401);
    await post("claim", { agent }, admin, 401);
    await post("enqueue", run, key, 403);
    const read = await post("history", {}, key);
    expect(read.role).toBe("Viewer");
    expect(read.workspace.members).toHaveLength(0);
    const { workspace } = await post("history", {}, admin);
    const member = workspace.members.find((m) => m.email === person.email);
    expect(member.passwordHash).toBeUndefined();
    expect(member.sessions).toBeUndefined();
    await api(
      admin,
      "remove",
      { id: admin.id, revision: workspace.revision },
      400,
    );
    expect(member.digest).toBeUndefined();
    await expect(button("Sign in")).toBeVisible();
    await auth(key);
    await expect(button("Sign out")).toBeVisible();
    await expect(button("New execution")).toHaveCount(0);
    await expect(button("Run again")).toHaveCount(0);
    await go("Settings");
    await expect(page.getByText("Team Admin access required")).toBeVisible();
    await button("Sign out").click();
    await expect(button("Sign in")).toBeVisible();
    await api(admin, "edit", {
      ...person,
      id: member.id,
      disabled: true,
      revision: workspace.revision,
    });
    await post("history", {}, key, 401);
    await post("inventory", {
      kind: "inventory",
      source: agent.name,
      cases: [{ name: "Test discovery", tags: ["@api"], projects: ["api"] }],
    });
    await expect(button("Sign in")).toBeVisible();
    await auth(admin);
    await expect(button("Sign out")).toBeVisible();
    await go("Settings");
    await snap("team-admin");
    await button("Invite member").click();
    await label("Full name").fill("Demo account");
    await label("Email").fill("demo@example.com");
    await button("Send invitation").click();
    await expect(page.getByText("Demo account")).toBeVisible();
    await button("Roles & permissions").click();
    await button("Execution policies").click();
    await page.getByRole("switch", { name: "Pause new runs" }).click();
    await button("Pause executions").click();
    await expect(button("New execution")).toBeDisabled();
    await page.getByRole("switch", { name: "Pause new runs" }).click();
    await button("Resume executions").click();
    await expect(button("New execution")).toBeEnabled();
    await button("Reporting & retention").click();
    await go("Test Suites", "Test suites");
    await label("Search suites").fill("Test discovery");
    await button("API contracts").click();
    await expect(page.getByText("Test discovery")).toBeVisible();
    await button("Close").click();
    await button("Reset").click();
    await snap("team-suites");
    await page.getByRole("switch", { name: "API contracts" }).click();
    await button("Disable suite").click();
    await expect(
      page.getByRole("switch", { name: "API contracts" }),
    ).not.toBeChecked();
    await post("enqueue", run, operator, 403);
    await page.getByRole("switch", { name: "API contracts" }).click();
    await button("Enable suite").click();
    await expect(
      page.getByRole("switch", { name: "API contracts" }),
    ).toBeChecked();
    await go("Environments");
    await page.getByRole("switch", { name: "QA", exact: true }).click();
    await button("Disable environment").click();
    await expect(
      page.getByRole("switch", { name: "QA", exact: true }),
    ).not.toBeChecked();
    await post("enqueue", { ...run, environment: "qa" }, operator, 403);
    await page
      .locator("section")
      .filter({ hasText: "Staging" })
      .getByText("Edit", { exact: true })
      .click();
    await page
      .getByRole("combobox", { name: "Allowed tests" })
      .selectOption("API");
    await page
      .getByRole("combobox", { name: "Maximum workers" })
      .selectOption("2");
    await button("Save changes").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await post(
      "enqueue",
      { ...run, grep: "@smoke", project: "chromium" },
      operator,
      403,
    );
    await snap("team-environments");
    await go("Runners");
    await page.getByRole("switch", { name: agent.name }).click();
    await button("Pause runner").click();
    await expect(
      page.getByRole("switch", { name: agent.name }),
    ).not.toBeChecked();
    await post("enqueue", run, operator, 202);
    expect((await post("claim", { agent })).job).toBeNull();
    await snap("team-runners");
    await page.getByRole("switch", { name: agent.name }).click();
    await button("Resume runner").click();
    await expect(page.getByRole("switch", { name: agent.name })).toBeChecked();
    expect((await post("claim", { agent })).job.id).toBe(run.id);
    await page.setViewportSize({ width: 375, height: 812 });
    for (const name of ["Settings", "Test Suites", "Environments", "Runners"]) {
      await go(name, name === "Test Suites" ? "Test suites" : name);
      await snap("admin-mobile-" + name.replace(" ", "-"));
    }
    await button("Sign out").click();
    await button("Forgot password?").click();
    await label("Email address").fill(operator.email);
    await button("Send reset link").click();
    await expect(page.getByRole("status")).toContainText("eligible");
    await expect.poll(() => mail(operator.email, "reset")).toBeTruthy();
    const ticket = mail(operator.email, "reset"),
      nextPass = randomUUID();
    await page.goto("/settings#reset=" + ticket);
    await label("New password").fill(nextPass);
    await label("Confirm password").fill(nextPass);
    await button("Reset password").click();
    await expect(button("Sign in")).toBeVisible();
    await api(operator, "session", {}, 401);
    await api(operator, "reset", { password, ticket }, 400);
    await api(operator, "login", { email: operator.email, password }, 401);
    await sign(operator, nextPass);
    await label("Remember me").check();
    await auth(operator, nextPass);
    await expect(button("Sign out")).toBeVisible();
    expect(
      (await context.cookies()).find((c) => c.name === "testmate").expires,
    ).toBeGreaterThan(Date.now() / 1000);
    await button("Personal preferences").first().click();
    await button("Change password").click();
    await label("Current password").fill(nextPass);
    await label("New password").fill(password);
    await label("Confirm password").fill(password);
    await button("Update password").click();
    await expect(button("Sign in")).toBeVisible();
    await api(operator, "session", {}, 401);
    const lead = await client("lead@example.com");
    await invite(lead, "QA Lead");
    await settings({ kind: "sync" }, lead);
    await settings(policy, lead, 403);
    const qa = await client("qa@example.com");
    await invite(qa, "QA Engineer");
    await settings({ kind: "sync" }, qa, 403);
    const adminChange = async (action, email, extra = {}) => {
      const { workspace } = await post("history", {}, admin);
      const record = workspace.members.find((v) => v.email === email);
      await api(admin, action, {
        id: record.id,
        revision: workspace.revision,
        ...extra,
      });
    };
    await adminChange("revoke", lead.email);
    await api(lead, "session", {}, 401);
    const pending = "demo@example.com",
      old = mail(pending);
    await adminChange("resend", pending);
    await api(
      lead,
      "activate",
      { name: "Expired", ticket: old, password },
      400,
    );
    const fresh = mail(pending);
    await adminChange("remove", pending);
    await api(
      lead,
      "activate",
      { name: "Revoked", ticket: fresh, password },
      400,
    );
    const denied = await admin.api.post("/api/runs/history", {
      headers: {
        "x-testmate-user": admin.id,
        Origin: "https://other.example.com",
      },
      data: {},
    });
    expect(denied.status()).toBe(403);
    await api(admin, "forgot", { email: "unknown@example.com" });
    for (let i = 0; i < 4; i++)
      await api(
        admin,
        "forgot",
        { email: "unknown@example.com" },
        i === 3 ? 429 : 200,
      );
    expect(errors).toEqual([]);
    console.log("Portal workflow passed on desktop, tablet and mobile");
  } catch (error) {
    await page.screenshot({ path: "test-results/error.png", fullPage: true });
    console.error(error.stack);
    process.exitCode = 1;
  }
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
  await app.close();
  rmSync(dir, { recursive: true, force: true });
}
