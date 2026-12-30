import type { drive_v3 } from "./index.js";
export { paginate } from "../../core/src/paginate.js";
type Drive = drive_v3.Drive;
type Metadata = drive_v3.Schema$File;

export function upload(client: Drive, metadata: Metadata, body: Blob) {
  return client.files.create({ supportsAllDrives: true, requestBody: metadata, media: { body } });
}
export function replace(client: Drive, fileId: string, body: Blob) {
  return client.files.update({ supportsAllDrives: true, fileId, media: { body } });
}
export function download(client: Drive, fileId: string, range?: string) {
  return client.files.get(
    { supportsAllDrives: true, fileId, alt: "media" },
    { responseType: "arraybuffer", headers: range ? { Range: range } : undefined },
  );
}
export function downloadStream(client: Drive, fileId: string, range?: string) {
  return client.files.get(
    { supportsAllDrives: true, fileId, alt: "media" },
    { responseType: "stream", headers: range ? { Range: range } : undefined },
  );
}
export async function move(client: Drive, fileId: string, parent: string) {
  const { data } = await client.files.get({ fileId, fields: "parents", supportsAllDrives: true });
  const parents = data.parents ?? [];
  return client.files.update({
    fileId,
    addParents: parents.includes(parent) ? undefined : parent,
    removeParents: parents.filter((p) => p !== parent).join(",") || undefined,
    supportsAllDrives: true,
  });
}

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

/** Retain the returned session URL privately to resume an interrupted upload. */
export function startResumable(
  client: Drive,
  metadata: Metadata,
  body: Blob | RangeSource,
  uploadRoot?: string,
) {
  return startSession(client, metadata, body, uploadRoot);
}

export function startResumableUpdate(
  client: Drive,
  fileId: string,
  metadata: Metadata,
  body: Blob | RangeSource,
  uploadRoot?: string,
) {
  return startSession(client, metadata, body, uploadRoot, { fileId });
}

async function startSession(
  client: Drive,
  metadata: Metadata,
  body: Blob | RangeSource,
  uploadRoot = "https://www.googleapis.com/upload/",
  update?: { fileId: string },
) {
  validateSource(body);
  const params = { supportsAllDrives: true, uploadType: "resumable", requestBody: metadata };
  const options = {
    rootUrl: uploadRoot,
    headers: {
      "X-Upload-Content-Type": body.type || "application/octet-stream",
      "X-Upload-Content-Length": String(body.size),
    },
  };
  const response = update
    ? await client.files.update({ ...params, ...update }, options)
    : await client.files.create(params, options);
  const session = response.headers.get("location");
  if (!session) throw new Error("Missing upload session location");
  return session;
}

export class UploadMetadataError extends Error {
  constructor(cause: unknown) {
    super("Drive upload completed but file metadata is unavailable", { cause });
    this.name = "UploadMetadataError";
  }
}

export interface ResumeOptions {
  chunkSize?: number;
  signal?: AbortSignal;
  fetch?: (session: string, init: RequestInit) => Promise<Response>;
}

/** Probe before writing and after ambiguous failures. A new invocation can continue the same session. */
export async function resumeUpload(
  session: string,
  body: Blob | RangeSource,
  { chunkSize = 8 * 1024 * 1024, signal, fetch: send = globalThis.fetch }: ResumeOptions = {},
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
  let confirmed: UploadMetadataError | undefined;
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
    let response: Response;
    try {
      response = await send(session, {
        method: "PUT",
        redirect: "follow",
        signal,
        headers: {
          "Content-Range": range,
          ...(chunk && body.type ? { "Content-Type": body.type } : {}),
        },
        body: chunk,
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
        if (!confirmed) stalls = 0;
        confirmed = new UploadMetadataError(error);
        await waitForRetry(stalls++, confirmed, signal, response.headers.get("retry-after"));
        probe = true;
        continue;
      }
    }
    try {
      await response.body?.cancel();
    } catch (error) {
      signal?.throwIfAborted();
      throw confirmed ?? error;
    }
    signal?.throwIfAborted();
    if (confirmed || response.status !== 308) {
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
    if (next > offset) stalls = 0;
    else if (!probe) await waitForRetry(stalls++, new Error("Upload made no progress"), signal);
    offset = next;
    probe = false;
  }
}

function validateSource(body: Blob | RangeSource) {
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
