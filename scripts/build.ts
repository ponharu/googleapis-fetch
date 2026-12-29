import { isDeepStrictEqual } from "node:util";
import { build } from "esbuild";
import {
  cpSync,
  readdirSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { manifest, packages } from "./packages.js";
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
  const expected = manifest(name, parts.length > 1);
  const file = `${dir}/package.json`;
  if (write) writeFileSync(file, JSON.stringify(expected, null, 2) + "\n");
  if (!isDeepStrictEqual(JSON.parse(readFileSync(file, "utf8")), expected))
    throw Error(`Manifest mismatch: ${file}`);
  const dist = `${dir}/dist`;
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist);
  const included = new Set<string>();
  for (const format of ["esm", "cjs"] as const) {
    const result = await build({
      entryPoints: parts.map((part) => `${dir}/src/${part}.ts`),
      outdir: dist,
      bundle: true,
      format,
      platform: "neutral",
      target: "es2022",
      metafile: true,
      outExtension: { ".js": format === "esm" ? ".js" : ".cjs" },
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
  return existsSync(`packages/${name}/src/helpers.ts`) ? ["index", "helpers"] : ["index"];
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
