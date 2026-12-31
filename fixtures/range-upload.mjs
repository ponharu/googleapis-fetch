import {
  startResumable,
  resumeUpload as resumeVideo,
} from "../packages/googleapis-fetch/dist/youtubeHelpers.js";
import { resumeUpload } from "../packages/drive/dist/helpers.js";
import { r2Source } from "../examples/r2-upload.ts";

export default {
  async fetch(request, { FILES }) {
    const size = 256 * 1024 + 5;
    const bytes = new Uint8Array(size);
    bytes[2] = 42;
    bytes[size - 1] = 77;
    await FILES.put("report", bytes);
    const source = r2Source(FILES, await FILES.head("report"));
    if (request.url.endsWith("/youtube")) {
      const options = {
        auth: {
          async getRequestHeaders() {
            return new Headers({ authorization: "Bearer synthetic" });
          },
        },
        chunkSize: 256 * 1024,
      };
      const session = await startResumable({ status: { privacyStatus: "private" } }, source, {
        ...options,
        part: ["status"],
      });
      return Response.json(await resumeVideo(session, source, options));
    }
    const writes = [];
    try {
      await resumeUpload("https://example.org/session", source, {
        chunkSize: 256 * 1024,
        async fetch(_, { body, headers }) {
          if (!body) return incomplete(2);
          const data = new Uint8Array(body);
          writes.push([
            new Headers(headers).get("Content-Range"),
            data.length,
            data[0],
            data.at(-1),
          ]);
          if (writes.length === 1) {
            if (request.url.endsWith("/replace")) await FILES.put("report", new Uint8Array(size));
            if (request.url.endsWith("/rewrite")) await FILES.put("report", bytes);
            return incomplete(size - 3);
          }
          return Response.json({ id: "done" });
        },
      });
      return Response.json({ writes });
    } catch (error) {
      return Response.json({ writes, error: error.message });
    }
  },
};

function incomplete(offset) {
  return new Response(null, { status: 308, headers: { Range: "bytes=0-" + (offset - 1) } });
}
