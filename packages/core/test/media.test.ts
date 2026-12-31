import { Readable } from "node:stream";
import { expect, it, vi } from "vitest";
import { createService, type ClientOptions, type Method, type MediaUpload } from "../src/index.js";

function files(fetch: ClientOptions["fetch"]) {
  return createService<{
    create: Method<
      { media: MediaUpload; requestBody?: { name: string; mimeType?: string } },
      unknown
    >;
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
  "preserves split surrogate pairs and byte boundaries (multipart %s)",
  async (multipart) => {
    const name = "A📂B";
    const expected = Buffer.concat([Buffer.from(name + "�"), bytes, Buffer.from("�C�")]);
    const client = files(async (_, init) => {
      expect(init.body).toBeInstanceOf(ReadableStream);
      const data = Buffer.from(await new Response(init.body).arrayBuffer());
      if (multipart) expect(data.includes(expected)).toBe(true);
      else expect(data).toEqual(expected);
      return Response.json({});
    });
    await client.create({
      media: {
        body: Readable.from([
          name.slice(0, 2),
          "",
          name.slice(2),
          "\uD800",
          bytes,
          "\uDC00C\uD800",
        ]),
      },
      requestBody: multipart ? { name: "file" } : undefined,
    });
  },
);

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

it.each([
  { body: "", expected: "text/plain" },
  { body: "text", mimeType: "text/html", expected: "text/html" },
  { body: new Blob([bytes], { type: "image/png" }), expected: "image/png" },
  { body: new Blob([bytes]), expected: "application/octet-stream" },
])("chooses $expected for a simple upload", async ({ body, mimeType, expected }) => {
  await files(async (_, init) => {
    expect(new Headers(init.headers).get("content-type")).toBe(expected);
    expect(init.body).toBe(body);
    return Response.json({});
  }).create({ media: { body, mimeType } });
});

it.each([
  { body: "text", expected: "text/plain" },
  { body: bytes, expected: "application/octet-stream" },
  { body: new Blob([bytes], { type: "image/png" }), expected: "image/png" },
  {
    body: new Blob(["html"], { type: "text/html" }),
    metadataType: "application/vnd.google-apps.document",
    expected: "text/html",
  },
  { body: new Blob([bytes]), metadataType: "image/png", expected: "image/png" },
  { body: "text", metadataType: "text/csv", expected: "text/csv" },
  { body: "text", metadataType: "text/csv", mimeType: "text/html", expected: "text/html" },
])(
  "chooses $expected for the multipart media part",
  async ({ body, mimeType, metadataType, expected }) => {
    await files(async (_, init) => {
      expect(await new Response(init.body).text()).toContain(
        "\r\nContent-Type: " + expected + "\r\n\r\n",
      );
      return Response.json({});
    }).create({ media: { body, mimeType }, requestBody: { name: "file", mimeType: metadataType } });
  },
);

it("rejects missing bodies and unsafe metadata before sending", async () => {
  const fetch = vi.fn();
  const client = files(fetch);
  for (const body of [null, undefined]) {
    await expect(client.create({ media: { body } as unknown as MediaUpload })).rejects.toThrow(
      "Missing media body",
    );
  }
  await expect(
    client.create({
      media: { body: "text" },
      requestBody: { name: "file", mimeType: "text/plain\r\nX-Other: injected" },
    }),
  ).rejects.toThrow("Invalid media MIME type");
  expect(fetch).not.toHaveBeenCalled();
});

it("releases the multipart source after EOF or a read error", async () => {
  const client = files(async (_, init) => {
    await new Response(init.body).arrayBuffer();
    return Response.json({});
  });
  const source = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(bytes);
      c.close();
    },
  });
  await client.create({ requestBody: { name: "test" }, media: { body: source } });
  expect(source.locked).toBe(false);
  const failed = new ReadableStream<Uint8Array>({
    pull() {
      throw new Error("source failed");
    },
  });
  await expect(
    client.create({ requestBody: { name: "test" }, media: { body: failed } }),
  ).rejects.toThrow("source failed");
  expect(failed.locked).toBe(false);
});

it("forwards multipart cancellation and releases the source during a pending read", async () => {
  const cancel = vi.fn();
  const source = new ReadableStream<Uint8Array>({ cancel });
  const client = files(async (_, init) => {
    const reader = (init.body as ReadableStream).getReader();
    await reader.read();
    expect(source.locked).toBe(true);
    await reader.cancel("stop");
    return Response.json({});
  });
  await client.create({ requestBody: { name: "test" }, media: { body: source } });
  expect(cancel).toHaveBeenCalledWith("stop");
  expect(source.locked).toBe(false);
});

it("rejects locked upload streams before sending metadata", async () => {
  const fetcher = vi.fn();
  const body = new ReadableStream<Uint8Array>();
  const reader = body.getReader();
  try {
    await expect(
      files(fetcher).create({ requestBody: { name: "test" }, media: { body } }),
    ).rejects.toThrow("locked");
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    reader.releaseLock();
  }
});

it("allows cancellation while the final multipart boundary is queued", async () => {
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.close();
    },
  });
  const client = files(async (_, init) => {
    const reader = (init.body as ReadableStream).getReader();
    await reader.read();
    await vi.waitFor(() => expect(source.locked).toBe(false));
    await reader.cancel();
    return Response.json({});
  });
  await client.create({ requestBody: { name: "test" }, media: { body: source } });
});

it("counts encoded bytes across split text and binary chunks only for multipart streams", async () => {
  const progress: number[] = [];
  const options = {
    onUploadProgress: ({ bytesRead }: { bytesRead: number }) => progress.push(bytesRead),
  };
  const requestBody = { name: "test" };
  const client = files(async (_, init) => {
    await new Response(init.body).arrayBuffer();
    return Response.json({});
  });
  await client.create({ media: { body: new Blob([bytes]).stream() } }, options);
  for (const body of ["text", bytes, new Blob([bytes])]) {
    await client.create({ requestBody, media: { body } }, options);
  }
  expect(progress).toEqual([]);
  const body = Readable.from(["a\uD83D", "", "\uDCC2", bytes]);
  await client.create({ requestBody, media: { body } }, options);
  expect(progress).toEqual([1, 5, 10]);
});

it.each(["stalls", "rejects"])(
  "releases the source after a progress error even if cleanup %s",
  async (cleanup) => {
    const error = new Error("progress failed");
    const cancel = vi.fn(async () => {
      if (cleanup === "stalls") return new Promise<void>(() => {});
      throw new Error("cleanup failed");
    });
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(bytes);
      },
      cancel,
    });
    const client = files(async (_, init) => {
      await new Response(init.body).arrayBuffer();
      return Response.json({});
    });
    await expect(
      client.create(
        { requestBody: { name: "test" }, media: { body } },
        {
          onUploadProgress() {
            throw error;
          },
        },
      ),
    ).rejects.toBe(error);
    expect(cancel).toHaveBeenCalledWith(error);
    expect(body.locked).toBe(false);
  },
);

it("limits reads ahead of the consumer and closes the iterator on cancellation", async () => {
  const next = vi.fn(async () => ({ done: false as const, value: bytes }));
  const close = vi.fn(async () => ({ done: true as const, value: undefined }));
  const destroy = vi.fn();
  const body = { destroy, [Symbol.asyncIterator]: () => ({ next, return: close }) };
  const onUploadProgress = vi.fn();
  const client = files(async (_, init) => {
    const reader = (init.body as ReadableStream).getReader();
    expect(next).not.toHaveBeenCalled();
    await reader.read();
    await vi.waitFor(() => expect(onUploadProgress).toHaveBeenCalledTimes(1));
    expect(next).toHaveBeenCalledTimes(1);
    await reader.cancel();
    return Response.json({});
  });
  await client.create({ requestBody: { name: "test" }, media: { body } }, { onUploadProgress });
  expect(close).toHaveBeenCalledTimes(1);
  expect(destroy).not.toHaveBeenCalled();
  expect(onUploadProgress).toHaveBeenCalledTimes(1);
});

it("releases pending multipart reads even when fetch ignores abort", async () => {
  const controller = new AbortController();
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({ cancel });
  const onUploadProgress = vi.fn();
  const client = files(async (_, init) => {
    const reader = (init.body as ReadableStream).getReader();
    await reader.read();
    const pending = reader.read();
    controller.abort();
    await pending;
    return Response.json({});
  });
  await expect(
    client.create(
      { requestBody: { name: "test" }, media: { body } },
      {
        signal: controller.signal,
        onUploadProgress,
      },
    ),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(cancel).toHaveBeenCalledWith(controller.signal.reason);
  expect(body.locked).toBe(false);
  expect(onUploadProgress).not.toHaveBeenCalled();
});

it.each([false, true])(
  "destroys a Node upload on cancellation (pending read: %s)",
  async (pending) => {
    const read = vi.fn();
    const body = new Readable({ read });
    const client = files(async (_, init) => {
      const reader = (init.body as ReadableStream).getReader();
      if (pending) {
        await reader.read();
        await vi.waitFor(() => expect(read).toHaveBeenCalled());
      } else {
        expect(read).not.toHaveBeenCalled();
      }
      await reader.cancel();
      return Response.json({});
    });
    await client.create({ requestBody: { name: "test" }, media: { body } });
    expect(body.destroyed).toBe(true);
  },
);
