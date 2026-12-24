// Writes the private settings for a portal that runs on this computer.
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const email = process.argv[2]?.trim().toLowerCase();
if (!/^[-a-z0-9._+]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email ?? "")) {
  console.error("Usage: npm run pc:setup -- you@example.com");
  process.exit(1);
}
const secret = () => randomBytes(32).toString("base64url");
const settings = {
  TESTMATE_ORIGIN: "http://127.0.0.1:3000",
  TESTMATE_LOCAL_MAIL: "1",
  TESTMATE_ADMIN_EMAIL: email,
  TESTMATE_SETUP_SECRET: secret(),
  TESTMATE_RUNNER_TOKEN: secret(),
};
try {
  writeFileSync(
    ".env.local",
    Object.entries(settings)
      .map(([key, value]) => key + "=" + value + "\n")
      .join(""),
    { flag: "wx", mode: 0o600 },
  );
  console.log("Created .env.local. Keep this file private.");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.error(".env.local already exists and was not changed.");
  process.exitCode = 1;
}
