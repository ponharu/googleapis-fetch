import { request } from "./request.js";
import type {
  APIRequestContext,
  Configured,
  BodyResponseCallback,
  ClientOptions,
  RequestOptions,
  ResourceConfig,
  ServiceConfig,
  StrictClient,
} from "./types.js";

export * from "./types.js";
export { ApiError, isApiError } from "./response.js";

/** Return the same service with status-aware response types. */
export function withResponseStatus<
  T extends object,
  Mode extends "required" | "enums" = "required",
>(client: T, _mode?: Mode): StrictClient<T, Mode, "status"> {
  return client as StrictClient<T, Mode, "status">;
}

export type ResourceConstructor<T> = new <D = {}>(
  context: APIRequestContext<D>,
) => Configured<T, D>;

export function createService<T>(
  config: ServiceConfig,
  options: ClientOptions | (() => ClientOptions) = {},
): T {
  const client = {};
  defineService(config, {})(client, options);
  return client as T;
}

export function defineService(config: ServiceConfig, namespace: object) {
  const initialize = defineResource(config, "Resource");
  return (client: object, options: ClientOptions | (() => ClientOptions) = {}) => {
    const context =
      typeof options === "function"
        ? {
            get _options() {
              return options();
            },
          }
        : { _options: options };
    initialize(client, context);
  };

  function defineResource(parent: ResourceConfig, prefix: string) {
    const children: Record<string, new (context: APIRequestContext) => object> = {};
    for (const [key, child] of Object.entries(parent.resources ?? {})) {
      const name = prefix + "$" + key[0].toUpperCase() + key.slice(1).toLowerCase();
      const initializeChild = defineResource(child, name);
      class Resource {
        constructor(context: APIRequestContext) {
          initializeChild(this, context);
        }
      }
      children[key] = Resource;
      Object.assign(namespace, { [name]: Resource });
    }
    return (target: object, context: APIRequestContext) => {
      // Keep credentials out of serialized clients and resources.
      Object.defineProperty(target, "context", { value: context });
      const client = target as Record<string, unknown>;
      for (const name of Object.keys(children)) client[name] = new children[name](context);
      attachMethods(client, parent.methods ?? {}, context, config.rootUrl);
    };
  }
}

function attachMethods(
  client: Record<string, unknown>,
  methods: NonNullable<ResourceConfig["methods"]>,
  context: APIRequestContext,
  rootUrl: string,
) {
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
      const settings = context._options;
      const result = request(
        method,
        { ...settings, rootUrl: settings.rootUrl ?? rootUrl },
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
}
