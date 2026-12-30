import { expect, it, vi } from "vitest";
import { drive } from "../src/index.js";
import {
  upload,
  replace,
  move,
  download,
  downloadStream,
  startResumable,
  resumeUpload,
  UploadMetadataError,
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
it("retries probes until Drive confirms which bytes to send", async ({ onTestFinished }) => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const start = Date.UTC(2026, 0, 1);
  vi.setSystemTime(start);
  const calls: [number, string][] = [];
  const result = resumeUpload("https://example.org/upload", new Blob(["abc"]), {
    fetch: async (_, init) => {
      calls.push([Date.now() - start, new Headers(init.headers).get("content-range")!]);
      switch (calls.length) {
        case 1:
          throw new TypeError("offline");
        case 2:
          return new Response(null, { status: 308 });
        case 3:
          return new Response(null, { status: 503, headers: { "Retry-After": "2" } });
        case 4:
          return new Response(null, {
            status: 500,
            headers: { "Retry-After": new Date(start + 5000).toUTCString() },
          });
        case 5:
          return new Response(null, { status: 308, headers: { range: "bytes=0-1" } });
        case 6:
          throw new TypeError("connection lost");
        default:
          return Response.json({ id: "done" });
      }
    },
  });
  await vi.runAllTimersAsync();
  await expect(result).resolves.toEqual({ id: "done" });
  expect(calls).toEqual([
    [0, "bytes */3"],
    [100, "bytes */3"],
    [100, "bytes 0-2/3"],
    [2100, "bytes */3"],
    [5000, "bytes */3"],
    [5000, "bytes 2-2/3"],
    [5100, "bytes */3"],
  ]);
});
it("probes without sending more bytes after an interrupted success response", async () => {
  const responses = [
    new Response(null, { status: 308 }),
    brokenResponse(200, { "Retry-After": "0" }),
    brokenResponse(503, { "Retry-After": "0" }),
    Response.json({ id: "done" }),
  ];
  const sent: Array<BodyInit | null | undefined> = [];
  const result = await resumeUpload("session", new Blob(["abc"]), {
    fetch: async (_, init) => {
      sent.push(init.body);
      return responses.shift()!;
    },
  });
  expect(result).toEqual({ id: "done" });
  expect(sent).toEqual([null, expect.any(Blob), null, null]);
});

it("never sends bytes when a completed session later reports 308", async () => {
  const fetch = vi
    .fn(async () => new Response(null, { status: 308 }))
    .mockResolvedValueOnce(brokenResponse(200, { "Retry-After": "0" }));
  await expect(resumeUpload("session", new Blob(["abc"]), { fetch })).rejects.toThrow(
    UploadMetadataError,
  );
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("bounds recovery when every metadata response is interrupted", async () => {
  const fetch = vi.fn(async () => brokenResponse(200, { "Retry-After": "0" }));
  await expect(resumeUpload("session", new Blob(["abc"]), { fetch })).rejects.toThrow(
    UploadMetadataError,
  );
  expect(fetch).toHaveBeenCalledTimes(4);
});

it("preserves the cancellation reason while reading completion metadata", async () => {
  const controller = new AbortController();
  const reason = new Error("cancel during read");
  const fetch = vi.fn(async () => {
    const body = new ReadableStream<Uint8Array>(
      {
        pull(stream) {
          controller.abort(reason);
          stream.error(new TypeError("interrupted"));
        },
      },
      { highWaterMark: 0 },
    );
    return new Response(body, { headers: { "Retry-After": "61" } });
  });
  await expect(
    resumeUpload("session", new Blob(["abc"]), { fetch, signal: controller.signal }),
  ).rejects.toBe(reason);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("cancels the wait for a metadata probe", async ({ onTestFinished }) => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const controller = new AbortController();
  const reason = new Error("cancel during wait");
  const fetch = vi.fn(async () => brokenResponse(200));
  const result = resumeUpload("session", new Blob(["abc"]), { fetch, signal: controller.signal });
  await vi.advanceTimersByTimeAsync(50);
  controller.abort(reason);
  await expect(result).rejects.toBe(reason);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("uses retry and range headers even when response cleanup fails", async () => {
  const ranges: string[] = [];
  const result = await resumeUpload("session", new Blob(["abc"]), {
    fetch: async (_, init) => {
      ranges.push(new Headers(init.headers).get("content-range")!);
      switch (ranges.length) {
        case 1:
          return new Response(null, { status: 308 });
        case 2:
          return brokenResponse(503, { "Retry-After": "0" });
        case 3:
          return brokenResponse(308, { range: "bytes=0-1" });
        default:
          return Response.json({ id: "done" });
      }
    },
  });
  expect(result).toEqual({ id: "done" });
  expect(ranges).toEqual(["bytes */3", "bytes 0-2/3", "bytes */3", "bytes 2-2/3"]);
});

it("respects cancellation during failed response cleanup", async () => {
  const controller = new AbortController();
  const fetch = vi.fn(async () => {
    const body = new ReadableStream({
      cancel() {
        controller.abort(new Error("stop"));
        throw new TypeError("connection lost");
      },
    });
    return new Response(body, { status: 308 });
  });
  await expect(
    resumeUpload("session", new Blob(["abc"]), { fetch, signal: controller.signal }),
  ).rejects.toThrow("stop");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("stops after three failed probe retries", async ({ onTestFinished }) => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const start = Date.now();
  const fetch = vi.fn(async () => new Response(null, { status: 502 }));
  const failure = expect(resumeUpload("session", new Blob(["abc"]), { fetch })).rejects.toThrow(
    "502",
  );
  await vi.runAllTimersAsync();
  await failure;
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(Date.now() - start).toBe(700);
});
it.each([
  [404, "0"],
  [429, "1"],
  [503, "61"],
])("stops on HTTP %i without a safe retry", async (status, delay) => {
  const fetch = vi.fn(
    async () => new Response(null, { status, headers: { "Retry-After": delay } }),
  );
  await expect(resumeUpload("session", new Blob(["abc"]), { fetch })).rejects.toThrow(
    String(status),
  );
  expect(fetch).toHaveBeenCalledTimes(1);
});
it("cancels a pending retry without sending another probe", async ({ onTestFinished }) => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const controller = new AbortController();
  const fetch = vi.fn(async () => new Response(null, { status: 503 }));
  const result = resumeUpload("session", new Blob(["abc"]), { fetch, signal: controller.signal });
  await vi.advanceTimersByTimeAsync(50);
  controller.abort(new Error("stop"));
  await expect(result).rejects.toThrow("stop");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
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

function brokenResponse(status: number, headers?: HeadersInit) {
  const body = new ReadableStream({
    start(controller) {
      controller.error(new TypeError("connection lost"));
    },
  });
  return new Response(body, { status, headers });
}
