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

/** Retain the returned session URL privately to resume an interrupted upload. */
export async function startResumable(
  client: Drive,
  metadata: Metadata,
  body: Blob,
  uploadRoot = "https://www.googleapis.com/upload/",
) {
  const response = await client.files.create(
    { supportsAllDrives: true, uploadType: "resumable", requestBody: metadata },
    {
      rootUrl: uploadRoot,
      headers: {
        "X-Upload-Content-Type": body.type || "application/octet-stream",
        "X-Upload-Content-Length": String(body.size),
      },
    },
  );
  const session = response.headers.get("location");
  if (!session) throw new Error("Missing upload session location");
  return session;
}

export interface ResumeOptions {
  chunkSize?: number;
  signal?: AbortSignal;
  fetch?: (session: string, init: RequestInit) => Promise<Response>;
}

/** Probe before writing and after ambiguous failures. A new invocation can continue the same session. */
export async function resumeUpload(
  session: string,
  body: Blob,
  { chunkSize = 8 * 1024 * 1024, signal, fetch: send = globalThis.fetch }: ResumeOptions = {},
): Promise<Metadata> {
  if (!Number.isSafeInteger(chunkSize) || chunkSize <= 0 || chunkSize % 262144)
    throw new RangeError("Chunk size must be a positive multiple of 256 KiB");
  let offset = 0;
  let probe = body.size > 0;
  let stalls = 0;
  for (;;) {
    const end = Math.min(body.size, offset + chunkSize);
    const range =
      probe || !body.size
        ? "bytes */" + body.size
        : "bytes " + offset + "-" + (end - 1) + "/" + body.size;
    let response: Response;
    try {
      response = await send(session, {
        method: "PUT",
        redirect: "follow",
        signal,
        headers: { "Content-Range": range },
        body: probe ? null : body.slice(offset, end, body.type),
      });
    } catch (error) {
      signal?.throwIfAborted();
      if (probe || ++stalls > 3) throw error;
      probe = true;
      continue;
    }
    if (response.ok) return (await response.json()) as Metadata;
    await response.body?.cancel();
    if (response.status !== 308) {
      if (response.status >= 500 && !probe && ++stalls <= 3) {
        probe = true;
        continue;
      }
      throw new Error("Resumable upload failed with HTTP " + response.status);
    }
    const ack = response.headers.get("range");
    const match = ack === null ? null : /^bytes=0-(\d+)$/i.exec(ack);
    const next = match ? Number(match[1]) + 1 : 0;
    if ((ack !== null && !match) || next < offset || next >= body.size || (!probe && next > end))
      throw new Error("Invalid upload acknowledgement");
    if (next > offset) stalls = 0;
    else if (!probe && ++stalls > 3) throw new Error("Upload made no progress");
    offset = next;
    probe = false;
  }
}
