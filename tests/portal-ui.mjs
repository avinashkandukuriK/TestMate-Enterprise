import { chromium, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import next from "next";

const dir = mkdtempSync(join(tmpdir(), "testmate-ui-"));
process.env.TESTMATE_LOCAL_DIR = dir;
const operator = (process.env.TESTMATE_OPERATOR_TOKEN = randomUUID());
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
  const auth = async (token) => {
    await label("Operator token").fill(token);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Connect", exact: true })
      .click();
  };
  try {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await snap("dashboard");
    await button("Connect").click();
    await button("Close").click();
    await button("Connect to run tests").click();
    await auth("bad-token");
    await expect(page.getByRole("dialog")).toContainText("Access denied");
    await page.keyboard.press("Escape");
    await expect(button("Connect to run tests")).toBeVisible();
    await label("Run label").fill("invalid label");
    await expect(button("Connect to run tests")).toBeDisabled();
    await button("Reset").click();
    await expect(label("Run label")).toHaveValue("reference");
    await page.getByText("Run from the command line").click();
    await button("Copy test command").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      "--project=chromium",
    );
    await button("Copy agent command").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "npm run agent",
    );
    await go("Settings");
    await label("Environment").selectOption("dev");
    await label("Parallel workers").selectOption("3");
    await page.getByRole("switch").uncheck();
    await button("Save defaults").click();
    await expect(page.getByRole("status")).toContainText("saved");
    await page.reload();
    await expect(label("Environment")).toHaveValue("dev");
    await go("Dashboard");
    await expect(label("Parallel workers")).toHaveValue("3");
    await expect(page.getByRole("switch")).not.toBeChecked();
    await go("Settings");
    await button("Restore defaults").click();
    await button("Connect with token").click();
    await auth(operator);
    await expect(button("Disconnect")).toBeVisible();
    await go("Executions");
    await expect(page.getByText("No executions yet")).toBeVisible();
    await go("Test Suites", "Test suites");
    await snap("suites");
    for (const name of [
      "Smoke",
      "Negative cases",
      "Web reference",
      "User interface",
      "Regression",
      "SauceDemo",
      "API contracts",
    ]) {
      await button("Configure " + name).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Dashboard",
      );
      if (name !== "API contracts") await go("Test Suites", "Test suites");
    }
    await expect(label("Project")).toHaveValue("api");
    await expect(page.getByRole("switch")).toHaveCount(0);
    await go("Environments");
    await button("Use STAGE").click();
    await expect(label("Environment")).toHaveValue("stage");
    await expect(label("Test suite")).toHaveValue("@api");
    await label("Run label").fill("local-qa");
    await button("Run tests").click();
    await expect(page.locator(".run")).toContainText("local-qa");
    await snap("connected");
    await go("Executions");
    await label("Search runs").fill("no-match");
    await button("Clear filters").click();
    await label("Filter by status").selectOption("QUEUED");
    await expect(page.locator(".run")).toHaveCount(1);
    await label("Filter by status").selectOption("");
    const post = async (action, data = {}) => {
      const response = await context.request.post("/api/runs/" + action, {
        data,
        headers: { Authorization: "Bearer " + runner },
      });
      expect(response.status()).toBe(200);
      return response.json();
    };
    const { job } = await post("claim");
    expect(job.request).toMatchObject({
      project: "api",
      environment: "stage",
      grep: "@api",
      workers: 2,
    });
    await button("Refresh").click();
    await expect(page.locator("summary .badge")).toHaveText("running");
    await post("update", {
      ...job,
      status: "PASSED",
      durationMs: 1024,
      tests: [
        {
          title: "Sample result",
          projectName: "api",
          status: "PASSED",
          durationMs: 814,
          retry: 0,
        },
      ],
    });
    await expect(page.locator("summary .badge")).toHaveText("passed", {
      timeout: 15000,
    });
    await page.locator(".run summary").click();
    await expect(page.getByText("Sample result")).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByText("Summary", { exact: true }).click();
    expect((await download).suggestedFilename()).toBe(job.id + ".json");
    await page.locator(".run-body").getByText("Artifacts").click();
    await expect(label("Execution")).toHaveValue(job.id);
    await snap("artifacts");
    for (const item of [
      "Run folder",
      "Open Playwright HTML",
      "Generate Allure report",
      "Open generated Allure report",
      "JUnit XML",
    ]) {
      await button("Copy " + item).click();
      expect(
        await page.evaluate(() => navigator.clipboard.readText()),
      ).toContain(job.id);
    }
    const summary = page.waitForEvent("download");
    await page.getByText("Download summary").click();
    expect((await summary).suggestedFilename()).toBe(job.id + ".json");
    await go("Executions");
    await page.locator(".run summary").click();
    await button("Reuse settings").click();
    await expect(label("Run label")).toHaveValue("local-qa");
    await page.setViewportSize({ width: 375, height: 812 });
    for (const name of [
      "Dashboard",
      "Executions",
      "Test Suites",
      "Environments",
      "Artifacts",
      "Settings",
    ]) {
      await go(name, name === "Test Suites" ? "Test suites" : name);
      await snap("mobile-" + name.replace(" ", "-"));
    }
    await button("Disconnect operator").click();
    await go("Executions");
    await expect(page.locator(".run")).toHaveCount(0);
    await button("Connect with token").click();
    await auth(operator);
    await expect(button("Disconnect")).toBeVisible();
    await button("Disconnect").click();
    await expect(button("Connect")).toBeVisible();
    expect(
      await page.evaluate(() => JSON.stringify(localStorage)),
    ).not.toContain(operator);
    expect(errors).toEqual([]);
    console.log(
      "All six screens passed desktop and mobile interaction checks.",
    );
  } catch (error) {
    await page.screenshot({ path: "test-results/error.png", fullPage: true });
    console.error(error.message);
    process.exitCode = 1;
  }
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
  await app.close();
  rmSync(dir, { recursive: true, force: true });
}
