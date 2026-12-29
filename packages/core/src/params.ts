export function mergeParams(...layers: (Record<string, unknown> | undefined)[]) {
  const params: Record<string, unknown> = Object.create(null);
  for (const layer of layers) {
    for (const [name, value] of Object.entries(layer ?? {})) {
      if (value === undefined) continue;
      if (name === "headers" && isHeaderBag(value) && isHeaderBag(params.headers)) {
        const headers = new Headers(params.headers);
        new Headers(value).forEach((v, k) => headers.set(k, v));
        params.headers = headers;
      } else {
        params[name] = value;
      }
    }
  }
  return params;
}

export function isHeaderBag(value: unknown): value is HeadersInit {
  return (
    typeof value === "object" &&
    value !== null &&
    (!Array.isArray(value) || value.every(Array.isArray))
  );
}
