import { execFileSync } from "node:child_process";
import {
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

mkdirSync(".cache", { recursive: true });
const cwd = mkdtempSync(".cache/docs-");
try {
  for (const manifest of globSync("packages/*/package.json")) {
    const pkg = JSON.parse(readFileSync(manifest, "utf8"));
    if (pkg.private) continue;
    const target = join(cwd, "node_modules", pkg.name);
    mkdirSync(dirname(target), { recursive: true });
    symlinkSync(resolve(dirname(manifest)), target, "dir");
  }

  const files = ["r2-upload", "worker-service-account"].map((name) => {
    const file = join(cwd, name + ".mts");
    writeFileSync(file, readFileSync("examples/" + name + ".ts"));
    return file;
  });
  for (const path of globSync([
    "README.md",
    "examples/README.md",
    "docs/**/*.md",
    "packages/*/README.md",
  ])) {
    const markdown = readFileSync(path, "utf8");
    const examples = Array.from(
      markdown.matchAll(/^```(?:ts|typescript)\s*\n([\s\S]*?)^```$/gm),
      (match) => match[1],
    );
    if (path === "docs/benchmarks.md" && !examples.length)
      throw Error("Expected a TypeScript example in " + path);
    examples.forEach((source, index) => {
      const file = join(cwd, path.replaceAll("/", "-") + "-" + (index + 1) + ".mts");
      writeFileSync(file, context(path, examples, index) + "\n" + source);
      files.push(file);
    });
  }
  execFileSync(
    "node_modules/.bin/tsc",
    [
      "--strict",
      "--noEmit",
      "--skipLibCheck",
      "--target",
      "ES2022",
      "--module",
      "NodeNext",
      ...files,
    ],
    { stdio: "inherit" },
  );
  console.log("Type-checked " + files.length + " documentation examples.");
} finally {
  rmSync(cwd, { recursive: true, force: true });
}

// Supply the application inputs and previous steps omitted from partial examples.
function context(path, examples, index) {
  if (path === "docs/auth.md") {
    const inputs = `import { google } from "googleapis-fetch";
      declare const clientId: string, clientSecret: string, redirectUri: string, state: string,
        code: string, idToken: string, credentials: {client_email: string, private_key: string};`;
    if (index === 1) return inputs + examples[0];
    if (examples[index].startsWith("import ")) return "";
    if (examples[index].includes("await client.request"))
      return inputs + "const client = new google.auth.OAuth2(clientId);";
    return inputs;
  }
  if (path === "docs/migration.md" && index === 1)
    return examples[0] + "declare const spreadsheetId: string;";
  if (path === "docs/helpers.md")
    return index === 0
      ? "declare const auth: string;"
      : `import { drive } from "@ponharu/googleapis-fetch-drive";
         const client = drive("v3");
         declare const blob: Blob, signal: AbortSignal;`;
  return "";
}
