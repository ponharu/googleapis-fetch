import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function measureStartup({ base, head }, directory, median) {
  const clients = [];
  const results = {};
  for (const [side, root] of Object.entries({ base, head })) {
    const aggregate = join(root, "packages/googleapis-fetch");
    const manifest = JSON.parse(readFileSync(join(aggregate, "package.json"), "utf8"));
    add(side + "Root", "googleapis-fetch", aggregate, true);
    if (side === "head" || manifest.exports["./calendar"])
      add(side + "Focused", "googleapis-fetch/calendar", aggregate, false);
    add(
      side + "Standalone",
      "@ponharu/googleapis-fetch-calendar",
      join(root, "packages/calendar"),
      false,
    );
  }
  add("officialRoot", "googleapis", join(head, "node_modules/googleapis"), true);
  add(
    "officialCalendar",
    "@googleapis/calendar",
    join(head, "node_modules/@googleapis/calendar"),
    false,
  );

  for (let round = 0; round < 6; round++) {
    for (const client of round % 2 ? [...clients].reverse() : clients) {
      const { cwd, imports, constructors, checks } = client;
      const sample = JSON.parse(
        execFileSync(process.execPath, ["start.mjs"], { cwd, encoding: "utf8" }),
      );
      imports.push(sample.importMs);
      constructors.push(sample.constructUs);
      if (round < 5) {
        const output = execFileSync(
          process.execPath,
          [
            join(head, "node_modules/typescript/bin/tsc"),
            "--module",
            "NodeNext",
            "--target",
            "ES2022",
            "--strict",
            "--skipLibCheck",
            "--types",
            "node",
            "--noEmit",
            "--extendedDiagnostics",
            "consumer.mts",
          ],
          { cwd, encoding: "utf8" },
        );
        const diagnostics = parseDiagnostics(output);
        client.files = diagnostics.files;
        if (round > 0) checks.push(diagnostics.totalSeconds);
      }
    }
  }
  for (const { name, imports, constructors, checks, files } of clients)
    results[name] = {
      importMs: median(imports),
      constructUs: median(constructors),
      totalSeconds: median(checks),
      files,
    };
  return results;

  function add(name, specifier, path, aggregate) {
    const cwd = join(directory, name);
    const modules = join(cwd, "node_modules");
    for (const scope of ["@ponharu", "@googleapis", "@types"])
      mkdirSync(join(modules, scope), { recursive: true });
    symlinkSync(
      path,
      join(modules, specifier === "googleapis-fetch/calendar" ? "googleapis-fetch" : specifier),
      "junction",
    );
    symlinkSync(join(head, "node_modules/@types/node"), join(modules, "@types/node"), "junction");
    const binding = aggregate ? "google" : "calendar";
    const create = aggregate ? 'google.calendar("v3")' : 'calendar("v3")';
    writeFileSync(
      join(cwd, "start.mjs"),
      `
      const start = performance.now();
      const { ${binding} } = await import("${specifier}");
      const loaded = performance.now();
      const client = ${create};
      const constructed = performance.now();
      if (typeof client.events.list !== "function") throw new Error("Expected Calendar v3");
      console.log(JSON.stringify({ importMs: loaded - start, constructUs: (constructed - loaded) * 1000 }));
    `,
    );
    writeFileSync(
      join(cwd, "consumer.mts"),
      `
      import { ${binding} } from "${specifier}";
      const client = ${create};
      const response = await client.events.list({ calendarId: "primary", maxResults: 10 });
      export const ids = response.data.items?.map(event => event.id);
    `,
    );
    clients.push({ cwd, name, imports: [], constructors: [], checks: [] });
  }
}

export function parseDiagnostics(output) {
  const files = Number(/^Files:\s+(\d+)\s*$/m.exec(output)?.[1]);
  const totalSeconds = Number(/^Total time:\s+([\d.]+)s\s*$/m.exec(output)?.[1]);
  assert.ok(
    Number.isSafeInteger(files) && files > 0 && Number.isFinite(totalSeconds) && totalSeconds > 0,
  );
  return { files, totalSeconds };
}
