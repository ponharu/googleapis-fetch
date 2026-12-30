import { expect, it, vi } from "vitest";
import { drive } from "../src/index.js";
import { resumeUpload, startResumableUpdate, UploadMetadataError } from "../src/helpers.js";

it.each([
  new Blob(["abc"], { type: "text/plain" }),
  { size: 3, type: "text/plain", version: "v1", read: vi.fn() },
])("starts an update at the existing file ID (%#)", async (source) => {
  const client = drive({
    version: "v3",
    fetch: async (url, init) => {
      expect(init.method).toBe("PATCH");
      expect(url.pathname).toBe("/custom/drive/v3/files/file-id");
      expect(url.searchParams.get("supportsAllDrives")).toBe("true");
      expect(url.searchParams.get("uploadType")).toBe("resumable");
      expect(new Headers(init.headers).get("x-upload-content-length")).toBe("3");
      expect(new Headers(init.headers).get("x-upload-content-type")).toBe("text/plain");
      expect(init.body).toBe('{"name":"doc"}');
      return new Response(null, { headers: { location: "https://example.org/session" } });
    },
  });
  const session = await startResumableUpdate(
    client,
    "file-id",
    { name: "doc" },
    source,
    "https://example.org/custom/",
  );
  expect(session).toBe("https://example.org/session");
  if ("read" in source) expect(source.read).not.toHaveBeenCalled();
});

it.each(["probe", "final PUT"])("recovers a broken response stream on a %s", async (step) => {
  const read = vi.fn(async () => ({ bytes: new ArrayBuffer(3), version: "v1" }));
  const responses = [
    new Response(
      new ReadableStream({
        start(controller) {
          controller.error(new Error("lost"));
        },
      }),
      { headers: { "Retry-After": "0" } },
    ),
    Response.json({ id: "done" }),
  ];
  if (step === "final PUT") responses.unshift(new Response(null, { status: 308 }));
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => responses.shift()!);
  await expect(
    resumeUpload("session", { size: 3, version: "v1", read }, { fetch }),
  ).resolves.toEqual({ id: "done" });
  expect(read).toHaveBeenCalledTimes(step === "probe" ? 0 : 1);
  expect(fetch).toHaveBeenLastCalledWith(
    "session",
    expect.objectContaining({
      method: "PUT",
      body: null,
      headers: { "Content-Range": "bytes */3" },
    }),
  );
});

it.each([308, 404])("does not restart a completed transfer on HTTP %i", async (status) => {
  const read = vi.fn();
  const fetch = vi
    .fn(async () => new Response(null, { status }))
    .mockResolvedValueOnce(new Response(null, { headers: { "Retry-After": "0" } }));
  await expect(
    resumeUpload("session", { size: 3, version: "v1", read }, { fetch }),
  ).rejects.toThrow(UploadMetadataError);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(read).not.toHaveBeenCalled();
});

it("bounds metadata probes across network, HTTP and body errors", async ({ onTestFinished }) => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const fetch = vi
    .fn(async () => new Response("{"))
    .mockResolvedValueOnce(new Response(null))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(new Response(null, { status: 500 }));
  const result = expect(resumeUpload("session", new Blob(["abc"]), { fetch })).rejects.toThrow(
    UploadMetadataError,
  );
  await vi.runAllTimersAsync();
  await result;
  expect(fetch).toHaveBeenCalledTimes(4);
});

it("preserves cancellation during metadata recovery", async ({ onTestFinished }) => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const controller = new AbortController();
  const fetch = vi.fn(async () => new Response(null));
  const result = resumeUpload("session", new Blob(["abc"]), { fetch, signal: controller.signal });
  await vi.advanceTimersByTimeAsync(50);
  controller.abort(new Error("stop"));
  await expect(result).rejects.toThrow("stop");
  expect(fetch).toHaveBeenCalledTimes(1);
});
