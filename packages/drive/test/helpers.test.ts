import { expect, it } from "vitest";
import { drive } from "../src/index.js";
import {
  upload,
  replace,
  move,
  download,
  downloadStream,
  startResumable,
  resumeUpload,
} from "../src/helpers.js";
it("starts a resumable upload with metadata, content type and size", async () => {
  const client = drive({
    version: "v3",
    fetch: async (url, init) => {
      expect(url.searchParams.get("supportsAllDrives")).toBe("true");
      expect(url.pathname).toBe("/upload/drive/v3/files");
      expect(url.searchParams.get("uploadType")).toBe("resumable");
      expect(new Headers(init.headers).get("x-upload-content-length")).toBe("3");
      expect(new Headers(init.headers).get("x-upload-content-type")).toBe("text/plain");
      expect(init.body).toBe('{"name":"doc"}');
      return new Response(null, { headers: { location: "https://example.org/session" } });
    },
  });
  expect(
    await startResumable(client, { name: "doc" }, new Blob(["abc"], { type: "text/plain" })),
  ).toBe("https://example.org/session");
});
it("probes after interruption and respects partial acknowledgements", async () => {
  const ranges: string[] = [];
  const chunks: string[] = [];
  const result = await resumeUpload("https://example.org/upload", new Blob(["abcdef"]), {
    fetch: async (_, init) => {
      expect(init.redirect).toBe("follow");
      ranges.push(new Headers(init?.headers).get("Content-Range")!);
      if (init?.body instanceof Blob) chunks.push(await init.body.text());
      switch (ranges.length) {
        case 1:
          return new Response(null, { status: 308 });
        case 2:
          throw new TypeError("interrupted");
        case 3:
          return new Response(null, { status: 308, headers: { range: "bytes=0-1" } });
        case 4:
          return new Response(null, { status: 308, headers: { range: "bytes=0-3" } });
        default:
          return Response.json({ id: "done" });
      }
    },
  });
  expect(result).toEqual({ id: "done" });
  expect(ranges).toEqual(["bytes */6", "bytes 0-5/6", "bytes */6", "bytes 2-5/6", "bytes 4-5/6"]);
  expect(chunks).toEqual(["abcdef", "cdef", "ef"]);
});
it("bounds retries when no bytes are acknowledged", async () => {
  let count = 0;
  await expect(
    resumeUpload("https://example.org/upload", new Blob(["abc"]), {
      fetch: async () => {
        count++;
        return new Response(null, { status: 308 });
      },
    }),
  ).rejects.toThrow("progress");
  expect(count).toBe(5);
});
it("rejects invalid offsets", async () => {
  await expect(
    resumeUpload("https://example.org/upload", new Blob(["abc"]), {
      fetch: async () => new Response(null, { status: 308, headers: { range: "bytes=0-9" } }),
    }),
  ).rejects.toThrow("acknowledgement");
});
it("supports ranged bytes and streams", async () => {
  const client = drive({
    version: "v3",
    fetch: async (url, init) => {
      expect(url.searchParams.get("alt")).toBe("media");
      expect(new Headers(init.headers).get("range")).toBe("bytes=1-2");
      return new Response("bc", { status: 206 });
    },
  });
  expect(new TextDecoder().decode((await download(client, "file", "bytes=1-2")).data)).toBe("bc");
  expect(await new Response((await downloadStream(client, "file", "bytes=1-2")).data).text()).toBe(
    "bc",
  );
});
it("creates, replaces and moves a file", async () => {
  const operations: string[] = [];
  const client = drive({
    version: "v3",
    fetch: async (url, init) => {
      operations.push(
        init.method +
          " " +
          (url.searchParams.get("uploadType") ?? url.searchParams.get("fields") ?? url.search),
      );
      return Response.json({ parents: ["old"] });
    },
  });
  await upload(client, { name: "a" }, new Blob(["content"]));
  await replace(client, "file", new Blob(["updated"]));
  await move(client, "file", "new");
  expect(operations.slice(0, 3)).toEqual(["POST multipart", "PATCH media", "GET parents"]);
  expect(operations[3]).toContain("addParents=new");
  expect(operations[3]).toContain("removeParents=old");
});
