import type { RangeSource } from "@ponharu/googleapis-fetch-drive/helpers";

interface Snapshot {
  key: string;
  size: number;
  etag: string;
  version: string;
  httpMetadata?: { contentType?: string };
}

interface Bucket {
  get(
    key: string,
    options: { range: { offset: number; length: number }; onlyIf: { etagMatches: string } },
  ): Promise<
    | Snapshot
    | (Snapshot & { body: { cancel(): Promise<void> }; arrayBuffer(): Promise<ArrayBuffer> })
    | null
  >;
}

// Keep the original head() snapshot with the session, including across requests.
export function r2Source(bucket: Bucket, snapshot: Snapshot): RangeSource {
  const { key, size, version, etag } = snapshot;
  return {
    size,
    version,
    type: snapshot.httpMetadata?.contentType,
    async read(start, end, signal) {
      signal?.throwIfAborted();
      const object = await bucket.get(key, {
        range: { offset: start, length: end - start },
        onlyIf: { etagMatches: etag },
      });
      if (!object || !("arrayBuffer" in object)) throw new Error("R2 object missing or changed");
      if (signal?.aborted || object.version !== version || object.size !== size) {
        await object.body.cancel().catch(() => {});
        signal?.throwIfAborted();
        throw new Error("R2 object missing or changed");
      }
      return { bytes: await object.arrayBuffer(), version: object.version };
    },
  };
}
