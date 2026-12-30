import { google } from "../packages/googleapis-fetch/dist/index.js";
export default {
  async fetch(request, env) {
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
