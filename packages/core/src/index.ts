import { request } from "./request.js";
import type {
  BodyResponseCallback,
  ClientOptions,
  RequestOptions,
  ResourceConfig,
  ServiceConfig,
  StrictClient,
} from "./types.js";

export * from "./types.js";
export { ApiError } from "./response.js";

/** Return the same service with status-aware response types. */
export function withResponseStatus<
  T extends object,
  Mode extends "required" | "enums" = "required",
>(client: T, _mode?: Mode): StrictClient<T, Mode, "status"> {
  return client as StrictClient<T, Mode, "status">;
}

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
  const { resources = {}, methods = {} } = config;
  const client: Record<string, unknown> = {};
  for (const name of Object.keys(resources)) {
    client[name] = resource(resources[name], defaults);
  }
  for (const name of Object.keys(methods)) {
    const method = methods[name];
    type Callback = BodyResponseCallback<unknown>;
    client[name] = (
      params: Record<string, unknown> | Callback = {},
      options?: RequestOptions | Callback,
      callback?: Callback,
    ) => {
      const done =
        typeof params === "function" ? params : typeof options === "function" ? options : callback;
      const result = request(
        method,
        defaults(),
        typeof params === "function" ? {} : params,
        typeof options === "function" ? undefined : options,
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
