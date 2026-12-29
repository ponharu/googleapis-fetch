import { request } from "./request.js";
import type {
  BodyResponseCallback,
  ClientOptions,
  RequestOptions,
  ResourceConfig,
  ServiceConfig,
} from "./types.js";

export * from "./types.js";
export { ApiError } from "./response.js";

export function createService<T>(
  config: ServiceConfig,
  options: ClientOptions | (() => ClientOptions) = {},
): T {
  return resource(config, () => {
    const settings = typeof options === "function" ? options() : options;
    return { ...settings, rootUrl: settings.rootUrl ?? config.rootUrl };
  }) as T;
}

function resource(config: ResourceConfig, defaults: () => ClientOptions) {
  const client: Record<string, unknown> = {};
  for (const [name, child] of Object.entries(config.resources ?? {})) {
    client[name] = resource(child, defaults);
  }
  for (const [name, method] of Object.entries(config.methods ?? {})) {
    type Callback = BodyResponseCallback<unknown>;
    client[name] = (
      params: Record<string, unknown> | Callback = {},
      options: RequestOptions | Callback = {},
      callback?: Callback,
    ) => {
      const done =
        typeof params === "function" ? params : typeof options === "function" ? options : callback;
      const result = request(
        method,
        defaults(),
        typeof params === "function" ? {} : params,
        typeof options === "function" ? {} : options,
      );
      if (!done) return result;
      void result.then(
        (response) => done(null, response),
        (error) => done(error),
      );
    };
  }
  return client;
}
