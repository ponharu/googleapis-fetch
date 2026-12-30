import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  rmSync,
  copyFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { serviceBundle } from "./measure.mjs";
import { focusedServices, serviceConsumers } from "./service-consumers.mjs";

const cwd = mkdtempSync(join(tmpdir(), "client-check-"));
try {
  const dependencies = {};
  const direct = {};
  const imports = [];
  const namespace = [];
  for (const dir of readdirSync("packages")) {
    const path = resolve("packages", dir);
    const pkg = JSON.parse(readFileSync(path + "/package.json", "utf8"));
    if (pkg.private) continue;
    for (const key of ["dependencies", "optionalDependencies", "peerDependencies"])
      assert.equal(Object.keys(pkg[key] ?? {}).length, 0);
    const [info] = JSON.parse(
      execFileSync("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", cwd], {
        cwd: path,
        encoding: "utf8",
      }),
    );
    assert.ok(info.files.some((file) => file.path === "LICENSE"));
    assert.ok(info.files.some((file) => file.path === "README.md"));
    for (const file of info.files) {
      assert.match(
        file.path,
        /^(?:LICENSE|README\.md|package\.json|dist\/(?:\w+\.(?:cjs|js)|types\/[\w./-]+\.d\.c?ts))$/,
      );
      const contents = readFileSync(join(path, file.path), "utf8");
      assert.doesNotMatch(
        contents,
        /workspace:|file:\/\/|\/Users\/|\/home\/|node_modules\/|registry\.[^/]+\/[^ ]*:_authToken/,
      );
    }
    const alias = dir === "googleapis-fetch" ? "googleapis" : "@googleapis/" + dir;
    dependencies[alias] = "file:./" + info.filename;
    direct[pkg.name] = dependencies[alias];
    for (const sub of Object.keys(pkg.exports)) {
      if (sub === "./package.json") continue;
      const key = alias + sub.slice(1);
      imports.push(key);
      namespace.push("import * as client" + namespace.length + ' from "' + key + '";');
    }
  }
  assert.equal(Object.keys(dependencies).length, 12);
  writeFileSync(
    join(cwd, "package.json"),
    JSON.stringify({ type: "module", private: true, dependencies: { ...dependencies, ...direct } }),
  );
  execFileSync("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd,
    stdio: "inherit",
  });
  for (const type of ["module", "commonjs"]) {
    const code = imports
      .map((name) =>
        type === "module" ? 'await import("' + name + '");' : 'require("' + name + '");',
      )
      .join("\n");
    execFileSync(process.execPath, ["--input-type=" + type, "-e", code], { cwd, stdio: "inherit" });
  }
  await checkServices();
  const migration = readFileSync("fixtures/migration.ts", "utf8")
    .replaceAll('from "googleapis"', 'from "googleapis-fetch"')
    .replaceAll('from "@googleapis/calendar"', 'from "@ponharu/googleapis-fetch-calendar"');
  writeFileSync(join(cwd, "migration.ts"), migration);
  writeFileSync(join(cwd, "migration.cts"), migration);
  copyFileSync("fixtures/consumer.ts", join(cwd, "consumer.ts"));
  copyFileSync("fixtures/strict.ts", join(cwd, "strict.ts"));
  copyFileSync("fixtures/strict.ts", join(cwd, "strict.cts"));
  const calls = ['import { google, type StrictClient } from "googleapis";'];
  for (const file of readdirSync("discovery/generated")) {
    const service = JSON.parse(readFileSync(join("discovery/generated", file), "utf8"));
    const { name, version } = service;
    calls.push(
      `const ${name}: StrictClient<ReturnType<typeof google.${name}>> = google.${name}("${version}");`,
    );
    checkRequired(calls, name, service);
  }
  writeFileSync(join(cwd, "required.ts"), calls.join("\n"));
  writeFileSync(join(cwd, "entry.ts"), namespace.join("\n"));
  writeFileSync(join(cwd, "entry.cts"), namespace.join("\n"));
  execFileSync(
    resolve("node_modules/.bin/tsc"),
    [
      "--noEmit",
      "--strict",
      "--target",
      "ES2022",
      "--module",
      "Node16",
      "entry.cts",
      "strict.cts",
      "migration.cts",
    ],
    { cwd, stdio: "inherit" },
  );
  execFileSync(
    resolve("node_modules/.bin/tsc"),
    [
      "--noEmit",
      "--strict",
      "--target",
      "ES2022",
      "--module",
      "NodeNext",
      "--moduleResolution",
      "NodeNext",
      "entry.ts",
      "consumer.ts",
      "migration.ts",
      "strict.ts",
      "required.ts",
    ],
    { cwd, stdio: "inherit" },
  );
  console.log(
    "Verified " +
      imports.length +
      " public entry points in isolated ESM, CommonJS and TypeScript consumers.",
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}

async function checkServices() {
  const source = [
    'import { google, OAuth2Client } from "googleapis-fetch";',
    'if (OAuth2Client !== google.auth.OAuth2) throw Error("Different OAuth constructors");',
  ];
  const code = Buffer.from(
    await serviceBundle(
      cwd,
      'import {OAuth2Client} from "@ponharu/googleapis-fetch-calendar";export const client=new OAuth2Client();',
    ),
  ).toString();
  assert.ok(code.includes("oauth2.googleapis.com/token"));
  assert.ok(!code.includes("JWT requires"));
  assert.ok(!code.includes("Automatic credential discovery"));
  for (const { service, version, client } of focusedServices) {
    const namespace = service + "_" + version;
    source.push(`
      import { ${service}, auth as ${service}Auth, ${namespace} } from "googleapis-fetch/${service}";
      const ${service}Client: ${namespace}.${client} = ${service}({ version: "${version}", auth: new google.auth.OAuth2() });
      if (${service}Auth !== google.auth || !(google.${service}("${version}") instanceof ${namespace}.${client}))
        throw Error("Different constructors for ${service}");
    `);
  }
  for (const file of ["services.ts", "services.cts"])
    writeFileSync(join(cwd, file), source.join("\n"));
  execFileSync(
    resolve("node_modules/.bin/tsc"),
    ["--strict", "--target", "ES2022", "--module", "NodeNext", "services.ts", "services.cts"],
    { cwd, stdio: "inherit" },
  );
  for (const file of ["services.js", "services.cjs"])
    execFileSync(process.execPath, [file], { cwd, stdio: "inherit" });

  for (const consumer of serviceConsumers) {
    const code = Buffer.from(await serviceBundle(cwd, consumer.contents)).toString();
    const aggregate = consumer.style === "google";
    assert.equal(code.includes("calendar/v3"), aggregate, consumer.name);
    for (const service of focusedServices) {
      assert.equal(
        code.includes(service.marker),
        aggregate || consumer.services.includes(service),
        consumer.name + ": " + service.service,
      );
    }
  }
}

function checkRequired(calls, path, resource) {
  for (const [name, method] of Object.entries(resource.methods ?? {})) {
    const required = Object.entries(method.parameters ?? {}).filter(([, field]) => field.required);
    const args = required.map(([key, field]) => {
      const value = { string: "value", integer: 1, boolean: true }[field.type];
      assert.notEqual(value, undefined);
      return [key, field.repeated ? [value] : value];
    });
    const call = path + "." + name;
    calls.push(`${call}(${JSON.stringify(Object.fromEntries(args))});`);
    if (!args.length) calls.push(`${call}();`);
    for (const [key] of args) {
      const rest = Object.fromEntries(args.filter(([other]) => other !== key));
      calls.push(`// @ts-expect-error Missing ${key}`, `${call}(${JSON.stringify(rest)});`);
    }
  }
  for (const [key, child] of Object.entries(resource.resources ?? {})) {
    checkRequired(calls, path + "." + key, child);
  }
}
