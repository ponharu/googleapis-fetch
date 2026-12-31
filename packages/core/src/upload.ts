import type { ClientOptions, MediaUpload } from "./types.js";

export function upload(
  media: MediaUpload,
  metadata: unknown,
  url: URL,
  headers: Headers,
  onUploadProgress: ClientOptions["onUploadProgress"],
  signal?: AbortSignal,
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
  const source = body;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let bytesRead = 0;
  let finished = false;
  let abort: () => void;
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(prefix));
      abort = () => {
        controller.error(signal?.reason);
        void cancel(signal?.reason).catch(() => {});
      };
      if (signal?.aborted) abort();
      else signal?.addEventListener("abort", abort, { once: true });
    },
    async pull(controller) {
      reader ??= source.getReader();
      try {
        const chunk = await reader.read();
        if (finished) return;
        if (chunk.done) {
          finish();
          controller.enqueue(encoder.encode(suffix));
          controller.close();
        } else {
          if (onUploadProgress && chunk.value.byteLength) {
            bytesRead += chunk.value.byteLength;
            onUploadProgress({ bytesRead });
          }
          controller.enqueue(chunk.value);
        }
      } catch (error) {
        void cancel(error).catch(() => {});
        throw error;
      }
    },
    cancel,
  });

  async function cancel(reason: unknown) {
    if (finished) return;
    const pending = reader ? reader.cancel(reason) : source.cancel(reason);
    finish();
    await pending;
  }

  function finish() {
    finished = true;
    signal?.removeEventListener("abort", abort);
    reader?.releaseLock();
  }
}

function normalizeBody(body: MediaUpload["body"]) {
  if (typeof body !== "object" || body instanceof ReadableStream || !(Symbol.asyncIterator in body))
    return body;
  const iterator = body[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  let pending = "";
  return new ReadableStream<Uint8Array>(
    {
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
        // Node's iterator cannot interrupt a pending read or close an unread stream.
        if (
          "pipe" in body &&
          typeof body.pipe === "function" &&
          "destroy" in body &&
          typeof body.destroy === "function"
        )
          body.destroy();
        await iterator.return?.();
      },
    },
    { highWaterMark: 0 },
  );
}
