import { Readable } from "node:stream";
import { expect, it, vi } from "vitest";
import { createService, type ClientOptions, type Method, type MediaUpload } from "../src/index.js";

function files(fetch: ClientOptions["fetch"]) {
  return createService<{
    create: Method<{ media: MediaUpload; requestBody?: { name: string } }, unknown>;
    get: Method<{ alt: string }, unknown>;
  }>(
    {
      rootUrl: "https://api.example/",
      methods: {
        create: { httpMethod: "POST", path: "v1/files", mediaUpload: "/upload/v1/files" },
        get: { httpMethod: "GET", path: "v1/files" },
      },
    },
    { fetch },
  );
}

const bytes = new Uint8Array([0, 255, 13, 10, 128]);

it("sends unmodified bytes as a simple upload", async () => {
  const client = files(async (url, init) => {
    expect(url.href).toBe("https://api.example/upload/v1/files?uploadType=media");
    expect(new Headers(init.headers).get("content-type")).toBe("application/octet-stream");
    expect(init.body).toBe(bytes);
    return Response.json({});
  });
  await client.create({ media: { body: bytes } });
});

it("streams a multipart upload with valid delimiters and unmodified media", async () => {
  const client = files(async (url, init) => {
    expect(url.searchParams.get("uploadType")).toBe("multipart");
    const content = new Headers(init.headers).get("content-type")!;
    const boundary = content.split("boundary=")[1];
    const body = await new Response(init.body).arrayBuffer();
    const expected = new Blob([
      "--" +
        boundary +
        '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"test"}\r\n',
      "--" + boundary + "\r\nContent-Type: image/png\r\n\r\n",
      bytes,
      "\r\n--" + boundary + "--\r\n",
    ]);
    expect(new Uint8Array(body)).toEqual(new Uint8Array(await expected.arrayBuffer()));
    return Response.json({});
  });
  await client.create({
    media: { mimeType: "image/png", body: new Blob([bytes]).stream() },
    requestBody: { name: "test" },
  });
});

it("returns binary and streaming responses without decoding", async () => {
  const fetcher = vi.fn(async () => new Response(bytes));
  const client = files(fetcher);
  const stream = await client.get({ alt: "media" }, { responseType: "stream" });
  const buffer = await client.get({ alt: "media" }, { responseType: "arraybuffer" });
  expect(new Uint8Array(await new Response(stream.data).arrayBuffer())).toEqual(bytes);
  expect(new Uint8Array(buffer.data)).toEqual(bytes);
});

it("uses a Blob for multipart requests when the source is buffered", async () => {
  const client = files(async (_url, init) => {
    expect(init.body).toBeInstanceOf(Blob);
    return Response.json({});
  });
  await client.create({ media: { body: bytes }, requestBody: { name: "file" } });
});

it("uses the response MIME type when downloading media without an explicit type", async () => {
  const text = '{"count":3}';
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(bytes, { headers: { "Content-Type": "application/octet-stream" } }),
    )
    .mockResolvedValueOnce(
      new Response(text, { headers: { "Content-Type": "text/plain; charset=UTF-8" } }),
    )
    .mockResolvedValueOnce(new Response(new TextEncoder().encode(text)))
    .mockResolvedValueOnce(Response.json({ count: 3 }));
  const client = files(fetcher);
  const download = async () => (await client.get({ alt: "media" })).data;
  const blob = await download();
  expect(blob).toBeInstanceOf(Blob);
  expect(new Uint8Array(await (blob as Blob).arrayBuffer())).toEqual(bytes);
  expect(await download()).toBe(text);
  expect(await download()).toBe(text);
  expect(await download()).toEqual({ count: 3 });
});

it.each([false, true])(
  "streams Node readable chunks without coercion (multipart %s)",
  async (multipart) => {
    const client = files(async (url, init) => {
      expect(url.searchParams.get("uploadType")).toBe(multipart ? "multipart" : "media");
      expect(init).toMatchObject({ duplex: "half" });
      const data = Buffer.from(await new Response(init.body).arrayBuffer());
      expect(data.includes(Buffer.concat([Buffer.from("abc"), bytes]))).toBe(true);
      return Response.json({});
    });
    await client.create({
      media: { body: Readable.from(["abc", Buffer.from(bytes)]) },
      requestBody: multipart ? { name: "file" } : undefined,
    });
  },
);
