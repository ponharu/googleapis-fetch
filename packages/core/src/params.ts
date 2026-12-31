import type { ClientOptions, OptionsInput, RequestOptions } from "./types.js";

export function mergeParams(...layers: OptionsInput<ClientOptions>["params"][]) {
  const params: Record<string, unknown> = Object.create(null);
  for (const layer of layers) {
    if (!layer) continue;
    for (const name of Object.keys(layer)) {
      const value = (layer as Record<string, unknown>)[name];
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

export function mergeOptions(defaults: ClientOptions, overrides: RequestOptions): RequestOptions;
export function mergeOptions(
  defaults: OptionsInput<ClientOptions>,
  overrides: OptionsInput<RequestOptions>,
): OptionsInput<RequestOptions>;
export function mergeOptions(
  defaults: OptionsInput<ClientOptions>,
  overrides: OptionsInput<RequestOptions>,
) {
  const merged = { ...defaults, ...definedOptions(overrides) };
  if (overrides.fetch !== undefined) delete merged.fetchImplementation;
  else if (overrides.fetchImplementation !== undefined) delete merged.fetch;
  if (defaults.retryConfig && overrides.retryConfig) {
    merged.retryConfig = { ...defaults.retryConfig, ...definedOptions(overrides.retryConfig) };
  }
  return merged;
}

function definedOptions<T extends object>(options: T): Partial<T> {
  const copy = { ...options };
  for (const name of Object.keys(copy) as (keyof T)[]) {
    if (copy[name] === undefined) delete copy[name];
  }
  return copy;
}
