import { test } from "node:test";
import assert from "node:assert/strict";
import { writeVersion } from "../src/lib/blob-version.ts";

test("compressed workspace reads use the matching strong storage version", async () => {
  const metadata = async () => ({ etag: '"a"' });
  assert.equal(await writeVersion('W/"a"', metadata), '"a"');
  assert.equal(await writeVersion('W/"old"', metadata), null);
  assert.equal(await writeVersion('W/"a"', async () => ({ etag: 'W/"a"' })), null);
});
test("strong workspace versions retain the original conditional write", async () => {
  assert.equal(await writeVersion('"a"', () => assert.fail()), '"a"');
});
