import assert from "node:assert/strict";
import * as googleapis from "googleapis";
import * as candidate from "../packages/googleapis-fetch/dist/index.js";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { format } from "oxfmt";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { version } = require("googleapis/package.json");
const aggregate =
  "packages/googleapis-fetch/" + require("../packages/googleapis-fetch/package.json").types;
const services = readdirSync("discovery/generated")
  .sort()
  .map((file) => {
    const { name, version } = JSON.parse(readFileSync("discovery/generated/" + file, "utf8"));
    return {
      name,
      version,
      namespace: name + "_" + version,
      reference: `node_modules/googleapis/build/src/apis/${name}/${version}.d.ts`,
    };
  });
const consumer = "fixtures/nested-inputs.ts";
const program = ts.createProgram([consumer, aggregate, ...services.map((s) => s.reference)], {
  module: ts.ModuleKind.NodeNext,
  strict: true,
  types: [],
});
const diagnostics = program.getSemanticDiagnostics(program.getSourceFile(consumer));
if (diagnostics.length)
  throw new Error(ts.formatDiagnostics(diagnostics, ts.createCompilerHost({})));
const checker = program.getTypeChecker();
const printer = ts.createPrinter({ removeComments: true });
const rows = [];
const runtime = [];
const additional = [];
const differences = [];
for (const { name, version, namespace, reference } of services) {
  const official = declarations(reference, namespace);
  const local = declarations(aggregate, namespace);
  const expected = inspect(googleapis, name, version, namespace, official);
  const actual = inspect(candidate, name, version, namespace, local);
  for (const key of expected) assert.ok(actual.has(key), `${namespace}.${key} missing`);
  for (const key of actual) if (!expected.has(key)) additional.push(namespace + "." + key);
  runtime.push(
    `| ${namespace} | ${official.exports.size - expected.size} / ${local.exports.size - actual.size} | ${expected.size} / ${actual.size} | ${expected.size - 1} / ${actual.size - 1} |`,
  );
  const counts = [];
  for (const category of ["exports", "schemas", "parameters"]) {
    const expected = official[category];
    const actual = local[category];
    let shared = 0;
    let matches = 0;
    let compatible = 0;
    for (const key of [...new Set([...expected.keys(), ...actual.keys()])].sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0,
    )) {
      const left = expected.get(key);
      const right = actual.get(key);
      let mismatch = "";
      if (left && right) {
        shared++;
        if (left.text === right.text) matches++;
        if (category === "exports") continue;
        if (!checker.isTypeAssignableTo(left.type, right.type))
          mismatch += " [Google to Fetch fails]";
        if (!checker.isTypeAssignableTo(right.type, left.type))
          mismatch += " [Fetch to Google fails]";
        if (!mismatch) compatible++;
        if (!mismatch && left.text === right.text) continue;
      }
      differences.push(
        `${namespace}.${key}${mismatch}    ${left?.text ?? "absent"} -> ${right?.text ?? "absent"}`,
      );
    }
    counts.push(`${shared} / ${expected.size}`);
    if (category !== "exports") counts.push(`${matches} / ${shared}`, `${compatible} / ${shared}`);
  }
  rows.push(`| ${namespace} | ${counts.join(" | ")} |`);
}
const output = "docs/types.md";
const report = `# Service type comparison

Run \`bun install --frozen-lockfile\`, \`bun run build\` and \`node scripts/compare-types.mjs\`.
Add \`--write\` to the last command to refresh this report after reviewing differences.

Names count shared names over all names in googleapis ${version}, by version namespace.
Fields are declared directly on Schema$ and Params$ interfaces, excluding inherited defaults.
Exact counts identical printed annotations and optionality over shared fields.
Mutual counts shared field values assignable in both directions under strict TypeScript.
This follows referenced types, but \`any\` can hide differences. Sheets and BigQuery deliberately use
\`unknown\` for cells so callers narrow values before use. Uploads use the Fetch media
type. Inline object fields can differ in nullability. Additional names come from the
[pinned Discovery snapshots](coverage.md).

These field checks exclude method overloads and class behavior. See [migration checks](compatibility.md)
for consumer examples compiled against both clients.

| Namespace | Export names | Schema fields | Exact | Mutual | Parameter fields | Exact | Mutual |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${rows.join("\n")}

## Runtime exports

Each pair shows googleapis ${version} / Fetch. Type-only names include schemas, parameters
and options. Runtime values include the service constructor and the resource constructors.
The check compares declared values with actual exports and verifies every official value
exists in Fetch. For both clients it checks factory instances, constructs each resource
directly and checks that nested resources share the service context.

| Namespace | Type only | Runtime values | Resource constructors |
| --- | ---: | ---: | ---: |
${runtime.join("\n")}

Additional Fetch values from Discovery: ${
  additional
    .sort()
    .map((key) => "`" + key + "`")
    .join(", ") || "none"
}.

See the [shared consumer checks](compatibility.md#shared-tests) for calls, overloads and limitations.

## Differences (googleapis to Fetch)

\`\`\`text
${differences.join("\n")}
\`\`\`
`;
const { code, errors } = await format(output, report, { printWidth: 100 });
if (errors.length) throw Error(JSON.stringify(errors));
if (process.argv.includes("--write")) writeFileSync(output, code);
else if (readFileSync(output, "utf8") !== code)
  throw Error("Stale type comparison. Run node scripts/compare-types.mjs --write");

function declarations(file, namespace) {
  const root = checker.getSymbolAtLocation(program.getSourceFile(file));
  const symbol = checker.getExportsOfModule(root).find((s) => s.name === namespace);
  if (!symbol) throw Error(`Missing ${namespace} in ${file}`);
  const service = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  const exports = new Map();
  const values = new Set();
  const schemas = new Map();
  const parameters = new Map();
  for (const item of checker.getExportsOfModule(service)) {
    if (item.flags & ts.SymbolFlags.Value) values.add(item.name);
    exports.set(item.name, { text: "present" });
    const fields = item.name.startsWith("Schema$")
      ? schemas
      : item.name.startsWith("Params$")
        ? parameters
        : undefined;
    if (!fields) continue;
    for (const declaration of item.declarations) {
      if (ts.isTypeAliasDeclaration(declaration)) continue;
      for (const member of declaration.members) {
        let key;
        if (ts.isPropertySignature(member)) key = member.name.text;
        else if (ts.isIndexSignatureDeclaration(member))
          key = "[" + member.parameters[0].type.getText() + "]";
        else throw Error(`Unexpected member of ${item.name}`);
        const type = printer.printNode(
          ts.EmitHint.Unspecified,
          member.type,
          member.getSourceFile(),
        );
        fields.set(item.name + "." + key, {
          text: (member.questionToken ? "?: " : ": ") + type,
          type: ts.isIndexSignatureDeclaration(member)
            ? checker.getTypeAtLocation(member.type)
            : checker.getTypeAtLocation(member),
        });
      }
    }
  }
  return { exports, schemas, parameters, values };
}

function inspect(sdk, name, version, namespace, declarations) {
  const api = sdk[namespace];
  const values = new Set(Object.keys(api));
  assert.deepEqual(values, declarations.values, namespace);
  const client = sdk.google[name]({ version, timeout: 1234 });
  const service = name[0].toUpperCase() + name.slice(1);
  assert.ok(client instanceof api[service], namespace);
  assert.equal(client.context._options.timeout, 1234);
  const visited = new Set([service]);
  visit(client, "Resource");
  assert.deepEqual(visited, values, namespace);
  return values;

  function visit(parent, prefix) {
    for (const [key, value] of Object.entries(parent)) {
      if (key === "context" || typeof value === "function") continue;
      const resource = prefix + "$" + key[0].toUpperCase() + key.slice(1).toLowerCase();
      const Constructor = api[resource];
      assert.ok(value instanceof Constructor, namespace + "." + resource);
      assert.equal(value.context, client.context);
      const direct = new Constructor(client.context);
      assert.equal(direct.context, client.context);
      visited.add(resource);
      visit(value, resource);
    }
  }
}
