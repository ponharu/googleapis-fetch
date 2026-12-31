interface Field {
  type?: string;
  $ref?: string;
  properties?: Record<string, Field>;
  additionalProperties?: Field;
  items?: Field;
  repeated?: boolean;
  enum?: string[];
  description?: string;
  required?: boolean;
}
interface Method {
  httpMethod: string;
  path: string;
  parameters?: Record<string, Field>;
  request?: Field;
  response?: Field;
  supportsMediaDownload?: boolean;
  mediaUpload?: { protocols: { simple: { path: string } } };
}
interface Resource {
  methods?: Record<string, Method>;
  resources?: Record<string, Resource>;
}
export interface Discovery extends Resource {
  name: string;
  version: string;
  revision: string;
  rootUrl: string;
  servicePath: string;
  schemas: Record<string, Field>;
}
const commonExports = `export { ApiError, isApiError, withResponseStatus } from "../../core/src/index.js";
export type * from "../../core/src/common.js";
export type { StrictGoogleAuthOptions } from "../../auth/src/index.js";`;

export function normalize(document: Discovery): Discovery {
  const { name, version, revision, rootUrl, servicePath } = document;
  return {
    ...normalizeResource(document),
    name,
    version,
    revision,
    rootUrl,
    servicePath,
    schemas: map(document.schemas, field),
  };
}

function map<T, U>(values: Record<string, T> = {}, transform: (value: T, key: string) => U) {
  return Object.fromEntries(
    Object.keys(values)
      .sort()
      .map((key) => [key, transform(values[key], key)]),
  ) as Record<string, U>;
}

// Keep each field definition and operation together so a change only affects its own line.
export function snapshot(value: unknown, indent = ""): string {
  if (
    value === null ||
    typeof value !== "object" ||
    "type" in value ||
    "$ref" in value ||
    "httpMethod" in value
  )
    return JSON.stringify(value);
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  if (!entries.length) return "{}";
  const next = indent + "  ";
  const lines = entries.map(([key, v]) => next + JSON.stringify(key) + ": " + snapshot(v, next));
  return "{\n" + lines.join(",\n") + "\n" + indent + "}" + (indent ? "" : "\n");
}

function normalizeResource(resource: Resource): Resource {
  return {
    methods:
      resource.methods &&
      map(resource.methods, (m) => ({
        httpMethod: m.httpMethod,
        path: m.path,
        parameters: m.parameters && map(m.parameters, parameter),
        request: m.request && field(m.request),
        response: m.response && field(m.response),
        supportsMediaDownload: m.supportsMediaDownload,
        mediaUpload: m.mediaUpload && {
          protocols: { simple: { path: m.mediaUpload.protocols.simple.path } },
        },
      })),
    resources: resource.resources && map(resource.resources, normalizeResource),
  };
}

function parameter(f: Field): Field {
  return {
    ...field(f),
    enum: f.enum ?? f.items?.enum,
    description: f.description?.trim() || undefined,
  };
}

function field(f: Field): Field {
  return {
    type: f.type,
    $ref: f.$ref,
    properties: f.properties && map(f.properties, field),
    additionalProperties: f.additionalProperties && field(f.additionalProperties),
    items: f.items && field(f.items),
    repeated: f.repeated,
    required: f.required === true || undefined,
  };
}

export function methodCount(r: Resource): number {
  return (
    Object.keys(r.methods ?? {}).length +
    Object.values(r.resources ?? {}).reduce((sum, child) => sum + methodCount(child), 0)
  );
}

export function generate(d: Discovery, multiple: boolean) {
  const { name, version } = d;
  const ns = name + "_" + version;
  const client = capitalize(name);
  const interfaces: string[] = [];
  let count = 0;
  let hasUpload = false;
  function resource(r: Resource, parts: string[]): object {
    const typeName = parts.length ? "Resource$" + parts.join("$") : client;
    const members = ["    readonly context: APIRequestContext;"];
    const methods =
      r.methods &&
      map(r.methods, (m, key) => {
        count++;
        const params = "Params$" + (parts.length ? typeName : "") + "$" + capitalize(key);
        const enums: string[] = [];
        const properties = Object.entries(m.parameters ?? {}).map(([k, v]) => {
          const values = v.enum;
          if (values?.length) {
            const union = values.map(quote).join(" | ");
            const literal = v.repeated || v.type === "array" ? `(${union})[]` : union;
            enums.push(`${quote(k)}?: ${literal}`);
          }
          const description = v.description
            ?.replace(/\s+/g, " ")
            .replaceAll("*/", "* /")
            .replaceAll("@", "&#64;");
          const doc = description ? `    /** ${description} */\n` : "";
          return `${doc}    ${quote(k)}?: ${type(v)};`;
        });
        if (m.request) properties.push(`    requestBody?: ${type(m.request)};`);
        if (m.mediaUpload) {
          hasUpload = true;
          properties.push("    media?: MediaUpload;");
        }
        interfaces.push(
          `  export interface ${params} extends StandardParameters {\n${properties.join("\n")}\n  }`,
        );
        const required = Object.entries(m.parameters ?? {})
          .filter(([, v]) => v.required)
          .map(([k]) => k);
        const requiredKeys = required.map(quote).join(" | ");
        const keys = enums.length
          ? `, ${requiredKeys || "never"}, ${!!m.supportsMediaDownload}, { ${enums.join("; ")} }`
          : m.supportsMediaDownload
            ? `, ${requiredKeys || "never"}, true`
            : requiredKeys && ", " + requiredKeys;
        members.push(
          `    ${quote(key)}: Method<${params}, ${m.response ? type(m.response) : m.supportsMediaDownload ? "unknown" : "void"}${keys}>;`,
        );
        return {
          httpMethod: m.httpMethod,
          path: d.servicePath + m.path,
          required: required.length ? required : undefined,
          mediaUpload: m.mediaUpload?.protocols.simple.path,
        };
      });
    const resources =
      r.resources &&
      map(r.resources, (child, key) => {
        const path = [...parts, capitalize(key)];
        members.push(`    ${quote(key)}: Resource$${path.join("$")};`);
        return resource(child, path);
      });
    interfaces.push(`  export interface ${typeName} {\n${members.join("\n")}\n  }`);
    if (parts.length)
      interfaces.push(`  export declare const ${typeName}: ResourceConstructor<${typeName}>;`);
    return { methods, resources };
  }
  const config = { rootUrl: d.rootUrl, ...resource(d, []) };
  const schemas = Object.entries(d.schemas).map(([k, v]) =>
    v.type === "object"
      ? `  export interface Schema$${identifier(k)} ${objectType(v)}`
      : `  export type Schema$${identifier(k)} = ${type(v)};`,
  );
  const code =
    `// Generated by scripts/discovery.ts from ${name} ${version}, revision ${d.revision}.
import { defineService, type ResourceConstructor, type APIRequestContext, type ServiceConstructor, type Configured, type ServiceSettings, type OptionParams, type ClientOptions, type OptionsInput, type RequestOptions, type Method, type StandardParameters${hasUpload ? ", type MediaUpload" : ""} } from "../../core/src/index.js";
${commonExports}
export type * as Common from "../../core/src/common.js";
export { auth, AuthPlus, OAuth2Client } from "../../auth/src/index.js";

const config = ${snapshot(config).trim()};

export namespace ${ns} {
  export interface Options<P extends OptionParams = Record<string, unknown>> extends ClientOptions<P> { version: "${version}" }

  const initialize = defineService(config, ${ns});
  export const ${client} = class ${client} {
    constructor(options?: RequestOptions | (() => RequestOptions)) {
      initialize(this, options);
    }
  } as ServiceConstructor<${client}>;

${interfaces.join("\n\n")}

${schemas.join("\n\n")}
}
` +
    (multiple
      ? ""
      : `
export const VERSIONS = { ${version}: ${ns}.${client} };

${serviceOverloads(name, version, "export ")}
export function ${name}(input: "${version}" | ${ns}.Options): object {
  const options = typeof input === "string" ? {version: input} : input;
  if (options.version !== "${version}") throw new Error("Expected ${name} ${version}");
  return new ${ns}.${client}(options);
}
`);
  return { code, count };
}

function serviceOverloads(name: string, version: string, prefix: string) {
  const ns = name + "_" + version;
  const client = capitalize(name);
  return `${prefix}function ${name}<R extends RequestOptions["responseType"], const P extends OptionsInput<RequestOptions>["params"] = undefined>(input: OptionsInput<${ns}.Options> & ServiceSettings<R, P>): Configured<${ns}.${client}, ServiceSettings<R, P>>;
${prefix}function ${name}<R extends RequestOptions["responseType"] = undefined, const P extends OptionsInput<RequestOptions>["params"] = undefined>(input: OptionsInput<${ns}.Options> & Partial<ServiceSettings<R, P>>): Configured<${ns}.${client}, Partial<ServiceSettings<R, P>>>;
${prefix}function ${name}(input: "${version}" | ${ns}.Options): ${ns}.${client};`;
}

function type(f: Field, nullable = false): string {
  if (f.repeated) return type({ ...f, repeated: false }) + "[]";
  if (f.$ref) return "Schema$" + identifier(f.$ref);
  if (f.type === "array" && f.items?.$ref) return type(f.items) + "[]";
  const suffix = nullable ? " | null" : "";
  switch (f.type) {
    case "array":
      return type(f.items!) + "[]" + suffix;
    case "object":
      return objectType(f) + suffix;
    case "integer":
    case "number":
      return "number" + suffix;
    case "string":
    case "boolean":
      return f.type + suffix;
    case "any":
      return "unknown";
    default:
      throw Error("Unknown field " + JSON.stringify(f));
  }
}

function objectType(f: Field) {
  if (f.additionalProperties) return `{ [key: string]: ${type(f.additionalProperties)} }`;
  const properties = Object.entries(f.properties ?? {}).map(
    ([k, v]) => `    ${quote(k)}?: ${type(v, true)};`,
  );
  return "{\n" + properties.join("\n") + "\n  }";
}

function capitalize(value: string) {
  return identifier(value[0].toUpperCase() + value.slice(1).toLowerCase());
}
function identifier(value: string) {
  if (!/^[A-Za-z_$][\w$]*$/.test(value)) throw Error("Invalid identifier " + value);
  return value;
}
function quote(key: string) {
  return JSON.stringify(key);
}

export function entry(name: string, versions: string[], base: string) {
  const client = capitalize(name);
  return `// Generated by scripts/discovery.ts.
import { create${client}Factory } from "./${base}.factory.generated.js";
${versions.map((v) => `import { ${name}_${v} } from "./${base}_${v}.generated.js";`).join("\n")}
export { ${versions.map((v) => name + "_" + v).join(", ")} };
${commonExports}
export type * as Common from "../../core/src/common.js";
export { auth, AuthPlus, OAuth2Client } from "../../auth/src/index.js";

export const VERSIONS = {
${versions.map((v) => `  ${v}: ${name}_${v}.${client},`).join("\n")}
};

export const ${name} = /* @__PURE__ */ create${client}Factory(VERSIONS, options => options);
`;
}

export function factory(name: string, versions: string[], base: string) {
  const client = capitalize(name);
  return `// Generated by scripts/discovery.ts.
import type { ClientOptions, Configured, OptionsInput, ServiceSettings, RequestOptions } from "../../core/src/index.js";
import type { VERSIONS, ${versions.map((v) => name + "_" + v).join(", ")} } from "./${base}.generated.js";

export function create${client}Factory(constructors: typeof VERSIONS, configure: (options: ClientOptions) => OptionsInput<ClientOptions> | (() => OptionsInput<ClientOptions>)) {
${versions.map((v) => serviceOverloads(name, v, "  ")).join("\n")}
  function ${name}(input: keyof typeof VERSIONS | ${versions.map((v) => name + "_" + v + ".Options").join(" | ")}): object {
    const options: ClientOptions & { version: keyof typeof VERSIONS } = typeof input === "string" ? { version: input } : input;
    switch (options.version) {
${versions.map((v) => `      case "${v}": return new constructors.${v}(configure(options));`).join("\n")}
      default: throw new Error("Expected ${name} ${versions.join(" or ")}");
    }
  }
  return ${name};
}
`;
}

export function aggregate(registry: { name: string; versions: string[]; standalone: boolean }[]) {
  const namespaces = ({ name, versions }: (typeof registry)[number]) =>
    versions.map((v) => name + "_" + v).join(", ");
  return `// Generated by scripts/discovery.ts.
import { auth } from "../../auth/src/index.js";
import type { ClientOptions, OptionsInput } from "../../core/src/index.js";
import { mergeOptions, mergeParams, toHeaders } from "../../core/src/params.js";
${registry
  .map((api) => {
    const { name, versions, standalone } = api;
    const source = standalone ? `../../${name}/src/index.js` : `./${name}.generated.js`;
    if (versions.length === 1)
      return `import { ${namespaces(api)}, type ${name} } from "${source}";`;
    const base = standalone ? `../../${name}/src/client` : `./${name}`;
    return `import { ${namespaces(api)}, VERSIONS as ${name}Versions } from "${source}";
import { create${capitalize(name)}Factory } from "${base}.factory.generated.js";`;
  })
  .join("\n")}

${registry.map((api) => `export { ${namespaces(api)} };`).join("\n")}
${commonExports}
export * as Common from "./common.js";
export { OAuth2Client } from "../../auth/src/index.js";
export { auth };
export class GoogleApis {
  readonly auth = auth;

  constructor(private defaults: OptionsInput<ClientOptions> = {}) {}

  getSupportedAPIs(): Record<string, string[]> {
    return {
${registry.map(({ name, versions }) => `      ${name}: ${JSON.stringify(versions)},`).join("\n")}
    };
  }

  options(options: OptionsInput<ClientOptions> = {}) {
    this.defaults = options;
  }

  private configure<V extends string>(version: V, input: V | (ClientOptions & { version: V })) {
    const local = typeof input === "string" ? { version: input } : input;
    if (local.version !== version) throw new Error("Expected " + version);
    return this.withDefaults(local);
  }

  private withDefaults(local: ClientOptions) {
    return () => {
      const defaults = this.defaults;
      const settings = mergeOptions(defaults, local);
      if (defaults.headers && local.headers) {
        const headers = toHeaders(defaults.headers);
        toHeaders(local.headers).forEach((value, key) => headers.set(key, value));
        settings.headers = headers;
      }
      if (defaults.params && local.params !== undefined) settings.params = mergeParams(defaults.params, local.params);
      return settings;
    };
  }

${registry.map(({ name, versions }) => (versions.length > 1 ? `  readonly ${name} = create${capitalize(name)}Factory(${name}Versions, options => this.withDefaults(options));` : `  readonly ${name} = ((input: Parameters<typeof ${name}>[0]) => new ${name}_${versions[0]}.${capitalize(name)}(this.configure("${versions[0]}", input))) as typeof ${name};`)).join("\n")}
}

export const google = /* @__PURE__ */ new GoogleApis();
`;
}
