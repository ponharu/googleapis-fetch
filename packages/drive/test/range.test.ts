import { expect, it, vi } from "vitest";
import { drive } from "../src/index.js";
import { resumeUpload, startResumable } from "../src/helpers.js";

const chunkSize = 256 * 1024;
const incomplete = (offset = 0) =>
  new Response(null, { status: 308, headers: offset ? { Range: "bytes=0-" + (offset - 1) } : {} });

it("initializes and probes completed uploads without reading the source", async () => {
  const source = { size: 4, type: "text/plain", version: "a", read: vi.fn() };
  const client = drive({
    version: "v3",
    fetch: async (_, init) => {
      const headers = new Headers(init.headers);
      expect(headers.get("x-upload-content-type")).toBe("text/plain");
      expect(headers.get("x-upload-content-length")).toBe("4");
      return new Response(null, { headers: { location: "https://example.org/session" } });
    },
  });
  const session = await startResumable(client, {}, source);
  await resumeUpload(session, source, { fetch: async () => Response.json({ id: "done" }) });
  await resumeUpload(
    session,
    { ...source, size: 0 },
    { fetch: async () => Response.json({ id: "empty" }) },
  );
  expect(source.read).not.toHaveBeenCalled();
});

it("reads only from verified offsets after partial and interrupted writes", async () => {
  const size = chunkSize + 10;
  const reads: number[][] = [];
  const read = async (start: number, end: number) => {
    reads.push([start, end]);
    return { version: "a", bytes: new ArrayBuffer(end - start) };
  };
  const responses = [
    incomplete(1),
    incomplete(4),
    new Response(null, { status: 503, headers: { "retry-after": "0" } }),
    incomplete(chunkSize),
    Response.json({ id: "done" }),
  ];
  const sent: number[] = [];
  await resumeUpload(
    "session",
    { size, version: "a", read },
    {
      chunkSize,
      fetch: async (_, init) => {
        if (init.body instanceof ArrayBuffer) sent.push(init.body.byteLength);
        return responses.shift()!;
      },
    },
  );
  expect(reads).toEqual([
    [1, chunkSize + 1],
    [4, chunkSize + 4],
    [chunkSize, size],
  ]);
  expect(sent).toEqual([chunkSize, chunkSize, 10]);
});

it.each([[-1], [1.5], [Number.MAX_SAFE_INTEGER + 1]])(
  "rejects size %i before probing",
  async (size) => {
    const fetch = vi.fn();
    await expect(
      resumeUpload("session", { size, version: "a", read: vi.fn() }, { fetch }),
    ).rejects.toThrow("size");
    expect(fetch).not.toHaveBeenCalled();
  },
);

it.each([
  [1, "a", "length"],
  [3, "a", "length"],
  [2, "b", "changed"],
] as const)("rejects %i bytes from version %s", async (length, version, message) => {
  const fetch = vi.fn(async () => incomplete());
  const read = async () => ({ version, bytes: new ArrayBuffer(length) });
  await expect(resumeUpload("session", { size: 2, version: "a", read }, { fetch })).rejects.toThrow(
    message,
  );
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("does not retry a failed source read as a failed PUT", async () => {
  const fetch = vi.fn(async () => incomplete());
  const read = async () => {
    throw new Error("missing");
  };
  await expect(resumeUpload("session", { size: 2, version: "a", read }, { fetch })).rejects.toThrow(
    "missing",
  );
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("stops before sending a cancelled read", async () => {
  const controller = new AbortController();
  const fetch = vi.fn(async () => incomplete());
  const read = async (_start: number, _end: number, signal?: AbortSignal) => {
    expect(signal).toBe(controller.signal);
    controller.abort(new Error("stop"));
    return { version: "a", bytes: new ArrayBuffer(2) };
  };
  await expect(
    resumeUpload("session", { size: 2, version: "a", read }, { fetch, signal: controller.signal }),
  ).rejects.toThrow("stop");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("rejects a recovery acknowledgement beyond the attempted range", async () => {
  const responses = [
    incomplete(),
    new Response(null, { status: 503, headers: { "retry-after": "0" } }),
    incomplete(chunkSize + 1),
  ];
  const read = vi.fn(async () => ({ version: "a", bytes: new ArrayBuffer(chunkSize) }));
  await expect(
    resumeUpload(
      "session",
      { size: chunkSize * 2, version: "a", read },
      { chunkSize, fetch: async () => responses.shift()! },
    ),
  ).rejects.toThrow("acknowledgement");
  expect(read).toHaveBeenCalledTimes(1);
});

it("rejects a missing source version before probing", async () => {
  const fetch = vi.fn();
  await expect(
    resumeUpload("session", { size: 2, version: "", read: vi.fn() }, { fetch }),
  ).rejects.toThrow("version");
  expect(fetch).not.toHaveBeenCalled();
});

it("stops if the source size changes mid-read", async () => {
  const fetch = vi.fn(async () => incomplete());
  const source = {
    size: 2,
    version: "a",
    async read() {
      source.size++;
      return { version: "a", bytes: new ArrayBuffer(2) };
    },
  };
  await expect(resumeUpload("session", source, { fetch })).rejects.toThrow("changed");
  expect(fetch).toHaveBeenCalledTimes(1);
});
