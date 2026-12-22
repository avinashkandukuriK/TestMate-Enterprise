// A compressed GET can carry a weak validator. Only use the storage
// metadata's strong validator if it still describes the snapshot we read.
export async function writeVersion(
  readTag: string,
  metadata: () => Promise<{ etag: string }>,
) {
  if (!readTag.startsWith("W/")) return readTag;
  const { etag } = await metadata();
  return etag && !etag.startsWith("W/") && readTag === "W/" + etag
    ? etag
    : null;
}
