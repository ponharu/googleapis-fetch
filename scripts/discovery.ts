import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const versions = {
  calendar: "v3",
  chat: "v1",
  classroom: "v1",
  docs: "v1",
  drive: "v3",
  driveactivity: "v2",
  forms: "v1",
  gmail: "v1",
  meet: "v2",
  oauth2: "v2",
  people: "v1",
  sheets: "v4",
  slides: "v1",
  tasks: "v1",
};
type Service = keyof typeof versions;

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
interface Discovery extends Resource {
  name: string;
  version: string;
  revision: string;
  rootUrl: string;
  servicePath: string;
  schemas: Record<string, Field>;
}
const commonExports = `export type * from "../../core/src/common.js";
export type * as Common from "../../core/src/common.js";
export type { StrictGoogleAuthOptions } from "../../auth/src/index.js";`;

const mode = process.argv[2];
if (mode && !["--check", "--update", "--upstream"].includes(mode)) throw Error("Unknown mode");
const services = Object.keys(versions) as Service[];
const aggregateOnly = new Set<Service>(["classroom", "driveactivity", "oauth2"]);
const rows: string[] = [];
for (const name of services) {
  const version = versions[name];
  const host = name === "calendar" ? "calendar-json" : name;
  const url =
    name === "drive" || name === "oauth2"
      ? `https://www.googleapis.com/discovery/v1/apis/${name}/${version}/rest`
      : `https://${host}.googleapis.com/$discovery/rest?version=${version}`;
  const file = `discovery/generated/${name}.json`;
  if (mode === "--update" || mode === "--upstream") {
    const response = await fetch(url);
    if (!response.ok) throw Error(`${url}: ${response.status}`);
    const document = (await response.json()) as Discovery;
    if (
      document.name !== name ||
      document.version !== version ||
      !/^\d{8}$/.test(document.revision)
    )
      throw Error(`Unexpected API at ${url}`);
    const resource = normalizeResource(document);
    if (methodCount(resource) !== methodCount(document))
      throw Error("Incomplete method snapshot for " + name);
    await emit(
      file,
      snapshot({
        ...resource,
        name,
        version,
        revision: document.revision,
        rootUrl: document.rootUrl,
        servicePath: document.servicePath,
        schemas: map(document.schemas, field),
      }),
    );
    if (mode === "--upstream") continue;
  }
  const document = JSON.parse(await readFile(file, "utf8")) as Discovery;
  const { code, count } = generate(document);
  const client = aggregateOnly.has(name) ? `googleapis-fetch/src/${name}` : `${name}/src/client`;
  await emit(`packages/${client}.generated.ts`, code);
  rows.push(
    `| [${name} ${version}](${url}) | ${document.revision} | ${Object.keys(document.schemas).length} | ${count} / ${methodCount(document)} |`,
  );
}
if (mode !== "--upstream") {
  await emit("packages/googleapis-fetch/src/client.generated.ts", aggregate());
  await emit(
    "docs/coverage.md",
    `# API coverage

Generated from pinned Google Discovery definitions with \`bun scripts/discovery.ts\`.
The method column counts generated operations against all operations in the pinned version.
These counts describe the available declarations and routes. See [compatibility](compatibility.md)
for comparisons with official clients and unsupported behavior. Other services and versions
are outside this release.

| Service and source | Revision | Schemas | Methods |
| --- | --- | ---: | ---: |
${rows.join("\n")}
`,
  );
}

async function emit(file: string, content: string) {
  if (mode === "--check" || mode === "--upstream") {
    const previous = await readFile(file, "utf8");
    if (previous !== content) {
      console.error(`${file} differs`);
      if (mode === "--upstream") {
        const before = JSON.parse(previous) as Discovery;
        const after = JSON.parse(content) as Discovery;
        console.error(
          `revision ${before.revision} -> ${after.revision}, methods ${methodCount(before)} -> ${methodCount(after)}, schemas ${Object.keys(before.schemas).length} -> ${Object.keys(after.schemas).length}`,
        );
      }
      process.exitCode = 1;
    }
    return;
  }
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}

function map<T, U>(values: Record<string, T> = {}, transform: (value: T, key: string) => U) {
  return Object.fromEntries(
    Object.keys(values)
      .sort()
      .map((key) => [key, transform(values[key], key)]),
  ) as Record<string, U>;
}

// Keep each field definition and operation together so a change only affects its own line.
function snapshot(value: unknown, indent = ""): string {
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

function methodCount(r: Resource): number {
  return (
    Object.keys(r.methods ?? {}).length +
    Object.values(r.resources ?? {}).reduce((sum, child) => sum + methodCount(child), 0)
  );
}

function generate(d: Discovery) {
  const { name, version } = d;
  const ns = name + "_" + version;
  const client = capitalize(name);
  const interfaces: string[] = [];
  let count = 0;
  let hasUpload = false;
  function resource(r: Resource, parts: string[]): object {
    const typeName = parts.length ? "Resource$" + parts.join("$") : client;
    const members: string[] = [];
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
          const description = v.description?.replace(/\s+/g, " ").replaceAll("*/", "* /");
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
    return { methods, resources };
  }
  const config = { rootUrl: d.rootUrl, ...resource(d, []) };
  const schemas = Object.entries(d.schemas).map(
    ([k, v]) => `  export interface Schema$${identifier(k)} ${objectType(v)}`,
  );
  const code = `// Generated by scripts/discovery.ts from ${name} ${version}, revision ${d.revision}.
import { createService, type ClientOptions, type Method, type StandardParameters${hasUpload ? ", type MediaUpload" : ""} } from "../../core/src/index.js";
${commonExports}
export { auth, OAuth2Client } from "../../auth/src/index.js";

const config = ${snapshot(config).trim()};

export namespace ${ns} {
  export interface Options extends ClientOptions { version: "${version}" }

  export class ${client} {
    constructor(options?: ClientOptions | (() => ClientOptions)) {
      Object.assign(this, createService<${client}>(config, options));
    }
  }

${interfaces.join("\n\n")}

${schemas.join("\n\n")}
}

export const VERSIONS = { ${version}: ${ns}.${client} };

export function ${name}(input: "${version}" | ${ns}.Options): ${ns}.${client} {
  const options = typeof input === "string" ? {version: input} : input;
  if (options.version !== "${version}") throw new Error("Expected ${name} ${version}");
  return new ${ns}.${client}(options);
}
`;
  return { code, count };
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

function aggregate() {
  return `// Generated by scripts/discovery.ts.
import { auth } from "../../auth/src/index.js";
import type { ClientOptions } from "../../core/src/index.js";
import { mergeOptions, mergeParams, toHeaders } from "../../core/src/params.js";
${services.map((name) => `import { ${name}_${versions[name]}, type ${name} } from "${aggregateOnly.has(name) ? `./${name}.generated.js` : `../../${name}/src/index.js`}";`).join("\n")}

${services.map((name) => `export { ${name}_${versions[name]} };`).join("\n")}
${commonExports}
export { OAuth2Client } from "../../auth/src/index.js";
export { auth };
export class GoogleApis {
  readonly auth = auth;

  constructor(private defaults: ClientOptions = {}) {}

  getSupportedAPIs(): Record<string, string[]> {
    return {
${services.map((name) => `      ${name}: ["${versions[name]}"],`).join("\n")}
    };
  }

  options(options: ClientOptions = {}) {
    this.defaults = options;
  }

  private configure<V extends string>(version: V, input: V | (ClientOptions & { version: V })) {
    const local = typeof input === "string" ? { version: input } : input;
    if (local.version !== version) throw new Error("Expected " + version);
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

${services.map((name) => `  readonly ${name}: typeof ${name} = (input) => new ${name}_${versions[name]}.${capitalize(name)}(this.configure("${versions[name]}", input));`).join("\n")}
}

export const google = /* @__PURE__ */ new GoogleApis();
`;
}
