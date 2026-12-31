import { existsSync, readdirSync } from "node:fs";

import { registry } from "./services.ts";
export { services, subpaths } from "./services.ts";

export const project = "https://github.com/ponharu/googleapis-fetch";
export const packages = existsSync("packages")
  ? readdirSync("packages")
      .sort()
      .filter((name) => existsSync(`packages/${name}/src/index.ts`))
  : [];

export function manifest(name: string, helpers: boolean) {
  const aggregate = name === "googleapis-fetch";
  const internal = name === "core" || name === "auth";
  return {
    name: aggregate ? name : `@ponharu/googleapis-fetch-${name}`,
    version: "0.0.0-semantic-release",
    ...(internal ? { private: true } : {}),
    description: aggregate
      ? "Google API clients built on Fetch"
      : `Google ${name} client for Fetch runtimes`,
    license: "Apache-2.0",
    repository: { type: "git", url: `git+${project}.git`, directory: `packages/${name}` },
    type: "module",
    sideEffects: false,
    files: ["dist", "LICENSE", "README.md"],
    main: "./dist/index.cjs",
    module: "./dist/index.js",
    types: `./dist/types/${name}/src/index.d.ts`,
    exports: {
      ".": entry(name, "index"),
      ...(helpers ? { "./helpers": entry(name, "helpers") } : {}),
      ...(aggregate
        ? Object.fromEntries(
            registry.map(({ name: service, standalone }) => [
              "./" + service,
              standalone
                ? entry(service, service, "index")
                : entry(name, service, service + ".generated"),
            ]),
          )
        : {}),
      ...(aggregate ? { "./youtube/helpers": entry(name, "youtubeHelpers") } : {}),
      "./package.json": "./package.json",
    },
    ...(!internal ? { publishConfig: { access: "public" as const } } : {}),
  };
}
function entry(name: string, part: string, source = part) {
  const declarations = `./dist/types/${name}/src/${source}`;
  return {
    import: { types: declarations + ".d.ts", default: `./dist/${part}.js` },
    require: { types: declarations + ".d.cts", default: `./dist/${part}.cjs` },
  };
}
