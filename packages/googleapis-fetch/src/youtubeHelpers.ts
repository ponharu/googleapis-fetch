import { request, withSignal } from "../../core/src/request.js";
import {
  transfer,
  validateSource,
  type RangeSource,
  type ResumeOptions,
} from "../../core/src/resumable.js";
import type { ClientAuth } from "../../core/src/types.js";
import type { youtube_v3 } from "./youtube.generated.js";

export type { RangeSource };
type Video = youtube_v3.Schema$Video;
type Source = Blob | RangeSource;
const endpoint = "https://www.googleapis.com/upload/youtube/v3/videos";

export interface UploadOptions extends ResumeOptions {
  auth: Exclude<ClientAuth, string>;
}

export class UploadMetadataError extends Error {
  constructor(cause: unknown) {
    super("YouTube upload completed but video metadata is unavailable", { cause });
    this.name = "UploadMetadataError";
  }
}

/** Save the session URL privately before transferring any bytes. */
export async function startResumable(
  metadata: Video,
  body: Source,
  options: Omit<UploadOptions, "chunkSize"> & { part: string[]; notifySubscribers?: boolean },
): Promise<string> {
  validateVideo(body);
  if (!options.part.length || options.part.some((part) => !part.trim()))
    throw new TypeError("Missing video part");
  const headers = await credentials(endpoint, options);
  headers.set("X-Upload-Content-Type", body.type || "application/octet-stream");
  headers.set("X-Upload-Content-Length", String(body.size));
  const { fetch: send, signal } = options;
  const response = await request(
    { httpMethod: "POST", path: "upload/youtube/v3/videos" },
    {
      rootUrl: "https://www.googleapis.com/",
      headers,
      signal,
      fetch: (url, init) => (send ?? globalThis.fetch)(url.href, { ...init, redirect: "manual" }),
      validateStatus: (status) => status === 200,
    },
    {
      part: options.part.join(","),
      notifySubscribers: options.notifySubscribers,
      uploadType: "resumable",
      requestBody: metadata,
    },
  );
  const location = response.headers.get("location");
  if (!location) throw new Error("Missing upload session location");
  return validateSession(location);
}

export async function resumeUpload(
  session: string,
  body: Source,
  options: UploadOptions,
): Promise<Video> {
  validateVideo(body);
  const url = validateSession(session);
  return transfer<Video>(url, body, UploadMetadataError, options, () => credentials(url, options));
}

function validateVideo(body: Source) {
  validateSource(body);
  if (!body.size) throw new RangeError("Empty video");
}

function validateSession(session: string) {
  const url = URL.canParse(session) ? new URL(session) : undefined;
  if (
    !url ||
    !["https://www.googleapis.com", "https://youtube.googleapis.com"].includes(url.origin) ||
    url.username ||
    url.password ||
    url.hash ||
    url.pathname !== "/upload/youtube/v3/videos" ||
    !url.searchParams.get("upload_id") ||
    url.searchParams.get("uploadType") !== "resumable"
  ) {
    throw new TypeError("Invalid YouTube upload session");
  }
  return url.href;
}

async function credentials(url: string, { auth, signal }: UploadOptions) {
  signal?.throwIfAborted();
  const headers = new Headers(await withSignal(auth.getRequestHeaders(new URL(url)), signal));
  if (!headers.get("authorization")) throw new TypeError("Missing YouTube authorization");
  return headers;
}
