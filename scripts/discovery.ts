import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { registry } from "./services.js";

import {
  type Discovery,
  normalize,
  generate,
  entry,
  factory,
  aggregate,
  methodCount,
  snapshot,
} from "./generator.js";
const mode = process.argv[2];
if (mode && !["--check", "--update", "--upstream"].includes(mode)) throw Error("Unknown mode");
const rows: string[] = [];
for (const { name, versions, standalone } of registry) {
  const target = standalone ? `${name}/src/client` : `googleapis-fetch/src/${name}`;
  const multiple = versions.length > 1;
  for (const version of versions) {
    const suffix = multiple ? "_" + version : "";
    const host = name === "calendar" ? "calendar-json" : name;
    const url =
      name === "drive" || name === "oauth2"
        ? `https://www.googleapis.com/discovery/v1/apis/${name}/${version}/rest`
        : `https://${host}.googleapis.com/$discovery/rest?version=${version}`;
    const file = `discovery/generated/${name}${suffix}.json`;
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
      const resource = normalize(document);
      if (methodCount(resource) !== methodCount(document))
        throw Error("Incomplete method snapshot for " + name);
      await emit(file, snapshot(resource));
      if (mode === "--upstream") continue;
    }
    const document = JSON.parse(await readFile(file, "utf8")) as Discovery;
    if (document.name !== name || document.version !== version)
      throw Error("Unexpected API in " + file);
    const { code, count } = generate(document, multiple);
    await emit(`packages/${target}${suffix}.generated.ts`, code);
    rows.push(
      `| [${name} ${version}](${url}) | ${document.revision} | ${Object.keys(document.schemas).length} | ${count} / ${methodCount(document)} |`,
    );
  }
  if (multiple && mode !== "--upstream") {
    const base = standalone ? "client" : name;
    await emit(`packages/${target}.generated.ts`, entry(name, versions, base));
    await emit(`packages/${target}.factory.generated.ts`, factory(name, versions, base));
  }
}
if (mode !== "--upstream") {
  await emit("packages/googleapis-fetch/src/client.generated.ts", aggregate(registry));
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
