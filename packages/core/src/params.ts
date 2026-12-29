export function mergeParams(...layers: (Record<string, unknown> | undefined)[]) {
  const params: Record<string, unknown> = Object.create(null);
  for (const layer of layers) {
    for (const [name, value] of Object.entries(layer ?? {})) {
      if (value === undefined) continue;
      if (name === "headers" && isHeaderBag(value) && isHeaderBag(params.headers)) {
        const headers = toHeaders(params.headers);
        toHeaders(value).forEach((v, k) => headers.set(k, v));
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

export function toHeaders(input?: HeadersInit): Headers {
  if (!input || Symbol.iterator in Object(input)) return new Headers(input);
  // JavaScript callers can pass optional values that Headers would stringify.
  return new Headers(
    Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)),
  );
}

export function definedOptions<T extends object>(options: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(options).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}
