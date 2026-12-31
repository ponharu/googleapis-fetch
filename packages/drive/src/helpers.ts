import {
  transfer,
  validateSource,
  type RangeSource,
  type ResumeOptions,
} from "../../core/src/resumable.js";
export type { RangeSource, ResumeOptions } from "../../core/src/resumable.js";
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

export function resumeUpload(session: string, body: Blob | RangeSource, options?: ResumeOptions) {
  return transfer<Metadata>(session, body, UploadMetadataError, options);
}
