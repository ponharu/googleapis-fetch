import type { MediaUpload } from "./types.js";

export function upload(
  media: MediaUpload,
  metadata: unknown,
  url: URL,
  headers: Headers,
): BodyInit {
  const mime =
    media.mimeType || (media.body instanceof Blob && media.body.type) || "application/octet-stream";
  if (/[\r\n]/.test(mime)) throw new TypeError("Invalid media MIME type");
  if (metadata === undefined) {
    headers.set("content-type", mime);
    url.searchParams.set("uploadType", "media");
    return media.body;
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
  if (!(media.body instanceof ReadableStream)) {
    return new Blob([prefix, media.body, suffix]);
  }
  const reader = media.body.getReader();
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(prefix));
    },
    async pull(controller) {
      const chunk = await reader.read();
      if (chunk.done) {
        controller.enqueue(encoder.encode(suffix));
        controller.close();
      } else {
        controller.enqueue(chunk.value);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}
