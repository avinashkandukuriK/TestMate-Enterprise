import nodemailer from "nodemailer";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { PolicyError } from "./workspace-store";

export async function send(
  to: string,
  purpose: "activate" | "reset" | "changed",
  secret?: string,
) {
  const {
    TESTMATE_ORIGIN: origin,
    TESTMATE_LOCAL_DIR,
    TESTMATE_LOCAL_MAIL,
    SMTP_URL,
    SMTP_FROM,
    VERCEL,
  } = process.env;
  const subject = {
    activate: "Activate your TestMate account",
    reset: "Reset your TestMate password",
    changed: "Your TestMate password changed",
  }[purpose];
  const text = secret
    ? subject +
      "\n\n" +
      origin +
      "/#" +
      purpose +
      "=" +
      secret +
      "\n\nThis link expires in " +
      (purpose === "activate" ? "24 hours." : "30 minutes.") +
      " Only use it if you expected this message."
    : subject +
      ". Contact your administrator immediately if you did not make this change.";
  try {
    if (
      !VERCEL &&
      TESTMATE_LOCAL_MAIL === "1" &&
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || "")
    ) {
      const dir = join(TESTMATE_LOCAL_DIR || ".testmate", "outbox");
      await mkdir(dir, { recursive: true, mode: 0o700 });
      await writeFile(
        join(dir, Date.now() + "-" + randomUUID() + ".json"),
        JSON.stringify({ to, subject, text }),
        { mode: 0o600 },
      );
      return;
    }
    if (!SMTP_URL?.startsWith("smtps://") || !SMTP_FROM) throw Error();
    const transport = nodemailer.createTransport(SMTP_URL);
    await transport.sendMail({ from: SMTP_FROM, to, subject, text });
  } catch {
    throw new PolicyError(
      "Email delivery failed. Check mail settings and retry.",
      503,
    );
  }
}
