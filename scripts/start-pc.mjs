// Runs the built portal on this computer and backs up accounts every day.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { backup } from "./backup.mjs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const { TESTMATE_ORIGIN: origin, TESTMATE_PORT } = process.env;
if (!origin)
  throw Error("Set up .env.local first: npm run pc:setup -- you@example.com");
if (!existsSync(".next/BUILD_ID")) throw Error("Run npm run build first.");
const url = new URL(origin);
const port = TESTMATE_PORT || (url.protocol === "http:" && url.port) || "3000";
const data = process.env.TESTMATE_LOCAL_DIR || ".testmate";
const folder = process.env.TESTMATE_BACKUP_DIR || join(data, "backups");

function save() {
  try {
    const file = backup(data, folder);
    if (file) console.log("Backed up accounts and settings to", file);
  } catch (error) {
    console.error("Backup failed:", error.message);
  }
}
save();
setInterval(save, 6 * 3600000).unref();

// Listen on this computer only. Other machines go through the HTTPS proxy.
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", port],
  { stdio: "inherit" },
);
for (const name of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(name, () => server.kill());
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
server.on("exit", (code) => process.exit(code ?? 0));
console.log("TestMate is starting at", origin);
