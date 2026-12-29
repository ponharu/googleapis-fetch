export function recordRequests(data: unknown = {}) {
  const calls: { url: URL; method?: string; headers: Headers; body?: BodyInit | null }[] = [];
  return {
    calls,
    fetch: async (url: URL, init: RequestInit) => {
      calls.push({ url, method: init.method, headers: new Headers(init.headers), body: init.body });
      return Response.json(data);
    },
  };
}
