import { get, put } from "@vercel/blob";
import { join } from "node:path";
import { mkdir, readFile, writeFile, readdir, unlink } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { retentionMs } from "./queue";
const day = 86400000;
function directory() {
  return join(process.env.TESTMATE_LOCAL_DIR || ".testmate", "reports");
}
export async function cleanupReports() {
  const dir = directory();
  for (const file of await readdir(dir).catch(() => [] as string[])) {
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
    await put("testmate/reports/" + id + ".gz", data, {
      access: "private",
      addRandomSuffix: false,
      ttlDays: days,
      contentType: "application/gzip",
    });
  } else {
    await mkdir(directory(), { recursive: true });
    await writeFile(join(directory(), expires + "." + id + ".gz"), data, {
      mode: 0o600,
    });
  }
  return expires;
}
export async function readReport(id: string) {
  if (process.env.VERCEL) {
    const result = await get("testmate/reports/" + id + ".gz", {
      access: "private",
      useCache: false,
    });
    return result?.statusCode === 200
      ? Buffer.from(await new Response(result.stream).arrayBuffer()).toString(
          "base64",
        )
      : null;
  }
  const file = (await readdir(directory())).find(
    (f) => f.endsWith("." + id + ".gz") && Number(f.split(".")[0]) > Date.now(),
  );
  return file
    ? (await readFile(join(directory(), file))).toString("base64")
    : null;
}
