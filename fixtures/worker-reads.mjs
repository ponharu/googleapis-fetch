import { google } from "../packages/googleapis-fetch/dist/index.js";
export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === "/cancel-stream") return cancelStream();
    const api = google.drive({
      version: "v3",
      rootUrl: env.ROOT,
      timeout: 3000,
      ...(new URL(request.url).search ? { fetch: (url, init) => fetch(url, init) } : {}),
      retryConfig: { retry: 1, retryDelay: 0 },
    });
    const allowed = new URL(request.url).pathname === "/retry";
    try {
      const { data } = await api.files.list(
        {},
        { retryConfig: { httpMethodsToRetry: allowed ? ["GET"] : [] } },
      );
      return Response.json(data);
    } catch (error) {
      return Response.json({ name: error.name, retryable: error.retryable });
    }
  },
};

async function cancelStream() {
  const abort = new AbortController();
  let cancelled = false;
  const source = new ReadableStream({
    cancel() {
      cancelled = true;
    },
  });
  const api = google.drive({
    version: "v3",
    fetchImplementation: async () => new Response(source),
  });
  const { data } = await api.files.get(
    { fileId: "sample", alt: "media" },
    { responseType: "stream", signal: abort.signal },
  );
  const reader = data.getReader();
  const reading = reader.read();
  abort.abort(new Error("consumer stopped"));
  try {
    await reading;
    throw Error("Unexpected end of stream");
  } catch (error) {
    return Response.json({ message: error.message, cancelled, locked: source.locked });
  }
}
