export interface RangeSource {
  readonly size: number;
  readonly type?: string;
  readonly version: string;
  /** Read [start, end) and return the version observed with these bytes. */
  read(
    start: number,
    end: number,
    signal?: AbortSignal,
  ): Promise<{ bytes: ArrayBuffer; version: string }>;
}

export interface ResumeOptions {
  chunkSize?: number;
  signal?: AbortSignal;
  fetch?: (session: string, init: RequestInit) => Promise<Response>;
}

/** Probe before writing and after ambiguous failures. A new invocation can continue the same session. */
export async function transfer<Metadata>(
  session: string,
  body: Blob | RangeSource,
  MetadataError: new (cause: unknown) => Error,
  { chunkSize = 8 * 1024 * 1024, signal, fetch: send = globalThis.fetch }: ResumeOptions = {},
  authorize?: () => Promise<Headers>,
): Promise<Metadata> {
  if (!Number.isSafeInteger(chunkSize) || chunkSize <= 0 || chunkSize % 262144)
    throw new RangeError("Chunk size must be a positive multiple of 256 KiB");
  validateSource(body);
  const { size } = body;
  const version = "read" in body ? body.version : undefined;
  let limit = size;
  let offset = 0;
  let probe = size > 0;
  let stalls = 0;
  let confirmed: Error | undefined;
  for (;;) {
    signal?.throwIfAborted();
    const end = Math.min(size, offset + chunkSize);
    const range =
      probe || !size ? "bytes */" + size : "bytes " + offset + "-" + (end - 1) + "/" + size;
    const chunk = probe
      ? null
      : size === 0
        ? new Blob([], { type: body.type })
        : await readChunk(body, version, offset, end, signal);
    signal?.throwIfAborted();
    if (!confirmed && body.size !== size) throw new Error("Upload source changed");
    if (!probe) limit = end;
    let credentials: Headers | undefined;
    if (authorize) {
      try {
        credentials = await authorize();
      } catch (error) {
        signal?.throwIfAborted();
        throw confirmed ?? error;
      }
    }
    signal?.throwIfAborted();
    let response: Response;
    try {
      response = await send(session, {
        method: "PUT",
        redirect: authorize ? "manual" : "follow",
        signal,
        headers: {
          ...Object.fromEntries(credentials ?? []),
          "Content-Range": range,
          ...(chunk && body.type ? { "Content-Type": body.type } : {}),
        },
        body: chunk ?? (authorize ? new Blob([]) : null),
      });
    } catch (error) {
      signal?.throwIfAborted();
      await waitForRetry(stalls++, confirmed ?? error, signal);
      probe = true;
      continue;
    }
    signal?.throwIfAborted();
    if (response.ok) {
      try {
        const metadata = (await response.json()) as Metadata;
        if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
          throw new Error("Invalid file metadata");
        signal?.throwIfAborted();
        return metadata;
      } catch (error) {
        signal?.throwIfAborted();
        if (!confirmed) stalls = 0;
        confirmed = new MetadataError(error);
        await waitForRetry(stalls++, confirmed, signal, response.headers.get("retry-after"));
        probe = true;
        continue;
      }
    }
    await response.body?.cancel().catch(() => undefined);
    signal?.throwIfAborted();
    if (confirmed || response.status !== 308 || (authorize && response.headers.has("location"))) {
      const error = confirmed ?? new Error("Resumable upload failed with HTTP " + response.status);
      if (response.status < 500) throw error;
      await waitForRetry(stalls++, error, signal, response.headers.get("retry-after"));
      probe = true;
      continue;
    }
    const ack = response.headers.get("range");
    const match = ack === null ? null : /^bytes=0-(\d+)$/i.exec(ack);
    const next = match ? Number(match[1]) + 1 : 0;
    if ((ack !== null && !match) || next < offset || next >= size || next > limit)
      throw new Error("Invalid upload acknowledgement");
    const retryAfter = authorize ? response.headers.get("retry-after") : null;
    if (next > offset) stalls = 0;
    if (!probe && next === offset) {
      await waitForRetry(stalls++, new Error("Upload made no progress"), signal, retryAfter);
    } else if (retryAfter) {
      await waitForRetry(0, new Error("Upload retry delay exceeds limit"), signal, retryAfter);
    }
    offset = next;
    probe = false;
  }
}

export function validateSource(body: Blob | RangeSource) {
  if (!Number.isSafeInteger(body.size) || body.size < 0)
    throw new RangeError("Invalid upload size");
  if ("read" in body && !body.version) throw new Error("Missing source version");
}

async function readChunk(
  body: Blob | RangeSource,
  version: string | undefined,
  start: number,
  end: number,
  signal?: AbortSignal,
) {
  if (!("read" in body)) return body.slice(start, end, body.type);
  const result = await body.read(start, end, signal);
  if (result.version !== version || body.version !== version)
    throw new Error("Upload source changed");
  if (result.bytes.byteLength !== end - start) throw new RangeError("Invalid upload range length");
  return result.bytes;
}

async function waitForRetry(
  attempt: number,
  error: unknown,
  signal?: AbortSignal,
  retryAfter?: string | null,
) {
  signal?.throwIfAborted();
  if (attempt >= 3) throw error;
  let delay = 100 * 2 ** attempt;
  if (retryAfter) {
    if (/^\d+$/.test(retryAfter)) delay = Number(retryAfter) * 1000;
    else {
      const date = Date.parse(retryAfter);
      if (Number.isFinite(date)) delay = Math.max(0, date - Date.now());
    }
  }
  if (delay > 60_000) throw error;
  if (!delay) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delay);
    function onAbort() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
