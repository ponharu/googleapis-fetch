import type { MediaUpload } from "./types.js";

export function upload(
  media: MediaUpload,
  metadata: unknown,
  url: URL,
  headers: Headers,
): BodyInit {
  if (media.body == null) throw new TypeError("Missing media body");
  const metadataType =
    metadata && typeof metadata === "object" && "mimeType" in metadata
      ? metadata.mimeType
      : undefined;
  const mime =
    media.mimeType ||
    (media.body instanceof Blob && media.body.type) ||
    (typeof metadataType === "string" && metadataType) ||
    (typeof media.body === "string" ? "text/plain" : "application/octet-stream");
  if (/[\r\n]/.test(mime)) throw new TypeError("Invalid media MIME type");
  const body = normalizeBody(media.body);
  if (body instanceof ReadableStream && body.locked) throw new TypeError("Media stream is locked");
  if (metadata === undefined) {
    headers.set("content-type", mime);
    url.searchParams.set("uploadType", "media");
    return body;
  }
  url.searchParams.set("uploadType", "multipart");
  const boundary = crypto.randomUUID();
  headers.set("content-type", "multipart/related; boundary=" + boundary);
  const prefix = [
    "--" + boundary,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify(metadata),
    "--" + boundary,
    "Content-Type: " + mime,
    "",
    "",
  ].join("\r\n");
  const suffix = "\r\n--" + boundary + "--\r\n";
  if (!(body instanceof ReadableStream)) {
    return new Blob([prefix, body, suffix]);
  }
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let cancelled = false;
  let finished = false;
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(prefix));
    },
    async pull(controller) {
      reader ??= body.getReader();
      try {
        const chunk = await reader.read();
        if (cancelled) return;
        if (chunk.done) {
          finished = true;
          reader.releaseLock();
          controller.enqueue(encoder.encode(suffix));
          controller.close();
        } else {
          controller.enqueue(chunk.value);
        }
      } catch (error) {
        reader.releaseLock();
        throw error;
      }
    },
    async cancel(reason) {
      if (finished) return;
      cancelled = true;
      if (!reader) return body.cancel(reason);
      try {
        await reader.cancel(reason);
      } finally {
        reader.releaseLock();
      }
    },
  });
}

function normalizeBody(body: MediaUpload["body"]) {
  if (typeof body !== "object" || body instanceof ReadableStream || !(Symbol.asyncIterator in body))
    return body;
  const iterator = body[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  let pending = "";
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await iterator.next();
      if (done) {
        if (pending) controller.enqueue(encoder.encode(pending));
        controller.close();
      } else if (typeof value === "string") {
        const text = pending + value;
        pending = /[\uD800-\uDBFF]$/.test(text) ? text.slice(-1) : "";
        controller.enqueue(encoder.encode(pending ? text.slice(0, -1) : text));
      } else if (value instanceof Uint8Array) {
        if (pending && value.byteLength) {
          controller.enqueue(encoder.encode(pending));
          pending = "";
        }
        controller.enqueue(value);
      } else {
        await iterator.return?.();
        throw new TypeError("Expected bytes or text from media stream");
      }
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}
