import { isDeepStrictEqual } from "node:util";
import { resolve } from "node:path";
import { build, type Plugin } from "esbuild";
import {
  cpSync,
  readdirSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { manifest, packages, services, subpaths } from "./packages.js";
import { spawnSync } from "node:child_process";

const write = process.argv.includes("--manifests");
const types = ".cache/types";
if (packages.length) {
  rmSync(types, { recursive: true, force: true });
  const inputs = packages.flatMap((name) =>
    entries(name).map((entry) => `packages/${name}/src/${entry}.ts`),
  );
  const result = spawnSync(
    "tsc",
    [
      "--declaration",
      "--emitDeclarationOnly",
      "--rootDir",
      "packages",
      "--outDir",
      types,
      "--strict",
      "--skipLibCheck",
      "--target",
      "ES2022",
      "--module",
      "ESNext",
      "--moduleResolution",
      "bundler",
      "--types",
      "node",
      ...inputs,
    ],
    { stdio: "inherit" },
  );
  if (result.status !== 0) throw Error("Declaration emit failed");
  emitCommonJSDeclarations();
}
for (const name of packages) {
  const dir = `packages/${name}`;
  const parts = entries(name);
  const expected = manifest(name, parts.includes("helpers"));
  const file = `${dir}/package.json`;
  if (write) writeFileSync(file, JSON.stringify(expected, null, 2) + "\n");
  if (!isDeepStrictEqual(JSON.parse(readFileSync(file, "utf8")), expected))
    throw Error(`Manifest mismatch: ${file}`);
  const dist = `${dir}/dist`;
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist);
  const included = new Set<string>();
  const inputs = Object.fromEntries(parts.map((part) => [part, `${dir}/src/${part}.ts`]));
  if (name === "googleapis-fetch") {
    for (const service of [...services, "core", "auth"])
      inputs[service] = `packages/${service}/src/index.ts`;
    for (const service of subpaths) inputs[service] = `${dir}/src/${service}.generated.ts`;
    inputs.params = "packages/core/src/params.ts";
    inputs.request = "packages/core/src/request.ts";
    inputs.response = "packages/core/src/response.ts";
  }
  for (const format of ["esm", "cjs"] as const) {
    const extension = format === "esm" ? ".js" : ".cjs";
    const result = await build({
      entryPoints: inputs,
      plugins: name === "googleapis-fetch" ? [sharedModules(inputs, extension)] : [],
      outdir: dist,
      bundle: true,
      format,
      platform: "neutral",
      target: "es2022",
      metafile: true,
      outExtension: { ".js": extension },
    });
    for (const path of Object.keys(result.metafile.inputs)) {
      if (!path.startsWith("packages/")) throw Error(`Unexpected bundled input: ${path}`);
      included.add(path.split("/")[1]);
    }
  }
  for (const dependency of new Set([...included, "core", "auth"])) {
    if (existsSync(`${types}/${dependency}`))
      cpSync(`${types}/${dependency}`, `${dist}/types/${dependency}`, { recursive: true });
  }
  cpSync("LICENSE", `${dir}/LICENSE`);
}
function entries(name: string) {
  if (name === "googleapis-fetch") return ["index", "youtubeHelpers"];
  return existsSync(`packages/${name}/src/helpers.ts`) ? ["index", "helpers"] : ["index"];
}

// Keep each service independently removable and share constructors across entry points.
function sharedModules(inputs: Record<string, string>, extension: string): Plugin {
  const outputs = new Map(
    Object.entries(inputs).map(([name, path]) => [resolve(path), "./" + name + extension]),
  );
  return {
    name: "shared-modules",
    setup(build) {
      build.onResolve({ filter: /\.js$/ }, ({ resolveDir, path }) => {
        const output = outputs.get(resolve(resolveDir, path.replace(/\.js$/, ".ts")));
        if (output) return { path: output, external: true };
      });
    },
  };
}

// Node16 resolves the declaration graph in the same module mode as its entry point.
function emitCommonJSDeclarations() {
  for (const file of readdirSync(types, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".d.ts")) continue;
    const path = `${types}/${file}`;
    const body = readFileSync(path, "utf8").replace(
      /((?:from\s+|import\()["']\.{1,2}\/[^"']+)\.js(["'])/g,
      "$1.cjs$2",
    );
    writeFileSync(path.slice(0, -2) + "cts", body);
  }
}
