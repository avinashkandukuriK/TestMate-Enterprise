import { get, put } from "@vercel/blob";
import { join } from "node:path";
import { mkdir, readFile, writeFile, readdir, unlink } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { retentionMs } from "./queue";
const day = 86400000;
const prefix = (key: string) =>
  key === "main" ? "reports" : "projects/" + key + "/reports";
function directory(key: string) {
  const base = process.env.TESTMATE_LOCAL_DIR || ".testmate";
  return key === "main"
    ? join(base, "reports")
    : join(base, "projects", key, "reports");
}
export async function cleanupReports(key = "main") {
  const dir = directory(key);
  for (const file of await readdir(/* turbopackIgnore: true */ dir).catch(
    () => [] as string[],
  )) {
    if (
      /^\d+\.[a-f0-9-]+\.gz$/i.test(file) &&
      Number(file.split(".")[0]) <= Date.now()
    )
      await unlink(join(dir, file)).catch(() => {});
  }
}
export async function saveReport(
  id: string,
  created: number,
  html: string,
  retention = 10,
  key = "main",
) {
  if (typeof html !== "string" || html.length > 4000000)
    throw Error("Report exceeds limit");
  const data = Buffer.from(html, "base64");
  const decoded = gunzipSync(data, { maxOutputLength: 32 * 1024 * 1024 });
  if (!/<html[\s>]/i.test(decoded.toString("utf8", 0, 2048)))
    throw Error("Expected HTML");
  const days = Math.floor((created + retentionMs - Date.now() - 60000) / day);
  if (days < 1) throw Error("Expired");
  const expires = Math.min(created + retention * day, Date.now() + days * day);
  if (process.env.VERCEL) {
    await put("testmate/" + prefix(key) + "/" + id + ".gz", data, {
      access: "private",
      addRandomSuffix: false,
      ttlDays: days,
      contentType: "application/gzip",
    });
  } else {
    await mkdir(directory(key), { recursive: true });
    await writeFile(join(directory(key), expires + "." + id + ".gz"), data, {
      mode: 0o600,
    });
  }
  return expires;
}
export async function readReport(id: string, key = "main") {
  if (process.env.VERCEL) {
    const result = await get("testmate/" + prefix(key) + "/" + id + ".gz", {
      access: "private",
      useCache: false,
    });
    return result?.statusCode === 200
      ? Buffer.from(await new Response(result.stream).arrayBuffer()).toString(
          "base64",
        )
      : null;
  }
  const file = (await readdir(/* turbopackIgnore: true */ directory(key))).find(
    (f) => f.endsWith("." + id + ".gz") && Number(f.split(".")[0]) > Date.now(),
  );
  return file
    ? (
        await readFile(/* turbopackIgnore: true */ join(directory(key), file))
      ).toString("base64")
    : null;
}
