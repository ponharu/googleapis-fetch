import { it, expect, vi } from "vitest";
import { resumeUpload, startResumable, UploadMetadataError } from "../src/youtubeHelpers.js";

const endpoint = "https://www.googleapis.com/upload/youtube/v3/videos";
const session = endpoint + "?uploadType=resumable&upload_id=example";
const body = new Blob(["abc"], { type: "video/mp4" });
const auth = {
  async getRequestHeaders() {
    return new Headers({ authorization: "Bearer synthetic" });
  },
};

it("starts a session with metadata and no media bytes", async () => {
  const metadata = { snippet: { title: "Example" }, status: { privacyStatus: "private" } };
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    expect(url.split("?")[0]).toBe(endpoint);
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
      part: "snippet,status",
      notifySubscribers: "false",
      uploadType: "resumable",
    });
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("manual");
    expect(await new Response(init.body).json()).toEqual(metadata);
    expect(Object.fromEntries(new Headers(init.headers))).toMatchObject({
      "x-upload-content-type": "video/mp4",
      "x-upload-content-length": "3",
      authorization: "Bearer synthetic",
    });
    return new Response(null, { headers: { location: session } });
  });
  expect(
    await startResumable(metadata, body, {
      auth,
      fetch,
      part: ["snippet", "status"],
      notifySubscribers: false,
    }),
  ).toBe(session);
  expect(fetch).toHaveBeenCalledOnce();
});

it("probes after a lost response and sends only the remaining bytes", async () => {
  const seen: string[] = [];
  const credentials = vi.fn(() => auth.getRequestHeaders());
  const fetch = async (url: string, init: RequestInit) => {
    expect(url).toBe(session);
    expect(init.redirect).toBe("manual");
    expect(init.method).toBe("PUT");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe("Bearer synthetic");
    seen.push(headers.get("content-range") + ":" + (await new Response(init.body).text()));
    switch (seen.length) {
      case 1:
        return new Response(null, { status: 308 });
      case 2:
        throw new TypeError("interrupted");
      case 3:
        return new Response(null, {
          status: 308,
          headers: { range: "bytes=0-1", "retry-after": "0" },
        });
      default:
        return Response.json({ id: "video" }, { status: 201 });
    }
  };
  await expect(
    resumeUpload(session, body, { fetch, auth: { getRequestHeaders: credentials } }),
  ).resolves.toEqual({ id: "video" });
  expect(seen).toEqual(["bytes */3:", "bytes 0-2/3:abc", "bytes */3:", "bytes 2-2/3:c"]);
  expect(credentials).toHaveBeenCalledTimes(4);
});

it("never sends more bytes after completion with unreadable metadata", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 308 }))
    .mockResolvedValueOnce(new Response("bad", { status: 201, headers: { "retry-after": "0" } }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  await expect(resumeUpload(session, body, { auth, fetch })).rejects.toThrow(UploadMetadataError);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[2][1].body.size).toBe(0);
});

it("stops at expired sessions without recreating them", async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 404 }));
  await expect(resumeUpload(session, body, { auth, fetch })).rejects.toThrow("404");
  expect(fetch).toHaveBeenCalledOnce();
});

it("rejects invalid locations on initiation and resume before authorizing a PUT", async () => {
  const location =
    "https://example.org/upload/youtube/v3/videos?uploadType=resumable&upload_id=sample";
  const fetch = vi.fn(async () => new Response(null, { headers: { location } }));
  const options = { auth, fetch, part: ["snippet"] };
  await expect(startResumable({}, body, options)).rejects.toThrow("Invalid YouTube upload session");
  for (const uri of [
    location,
    endpoint,
    session.replace("https:", "http:"),
    session.replace("/videos", "/other"),
  ])
    await expect(resumeUpload(uri, body, options)).rejects.toThrow(
      "Invalid YouTube upload session",
    );
  expect(fetch).toHaveBeenCalledOnce();
});

it("stops while waiting for credentials", async () => {
  const controller = new AbortController();
  const fetch = vi.fn();
  const waiting = { getRequestHeaders: () => new Promise<Headers>(() => {}) };
  const pending = resumeUpload(session, body, { auth: waiting, signal: controller.signal, fetch });
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(fetch).not.toHaveBeenCalled();
});

it("does not follow a redirect or treat it as a chunk acknowledgement", async () => {
  const fetch = vi.fn(
    async () =>
      new Response(null, { status: 308, headers: { location: "https://example.org/redirect" } }),
  );
  await expect(resumeUpload(session, body, { auth, fetch })).rejects.toThrow("308");
  expect(fetch).toHaveBeenCalledOnce();
});

it("honors a retry delay on an incomplete status probe", async ({ onTestFinished }) => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 308, headers: { "retry-after": "1" } }))
    .mockResolvedValueOnce(Response.json({ id: "done" }));
  const pending = resumeUpload(session, body, { auth, fetch });
  await vi.advanceTimersByTimeAsync(999);
  expect(fetch).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  await expect(pending).resolves.toEqual({ id: "done" });
});

it("retains confirmed completion when credentials fail during a metadata probe", async () => {
  const getRequestHeaders = vi
    .fn()
    .mockResolvedValueOnce(await auth.getRequestHeaders())
    .mockResolvedValueOnce(await auth.getRequestHeaders())
    .mockRejectedValueOnce(new Error("renewal failed"));
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 308 }))
    .mockResolvedValueOnce(new Response("bad", { status: 201, headers: { "retry-after": "0" } }));
  await expect(resumeUpload(session, body, { auth: { getRequestHeaders }, fetch })).rejects.toThrow(
    UploadMetadataError,
  );
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(getRequestHeaders).toHaveBeenCalledTimes(3);
});
