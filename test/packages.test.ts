import { expect, it } from "vitest";
import { manifest, services } from "../scripts/packages.js";
it("separates client entry points from opt-in helpers", () => {
  for (const name of services) {
    const pkg = manifest(name, true);
    expect(pkg.exports["./helpers"]?.import.default).toBe("./dist/helpers.js");
    expect(pkg.exports["."].require.default).toBe("./dist/index.cjs");
    expect(pkg).not.toHaveProperty("dependencies");
    expect(manifest(name, false).exports).not.toHaveProperty("./helpers");
  }
});
it("keeps the shared implementation private", () => {
  for (const name of ["core", "auth"]) expect(manifest(name, false).private).toBe(true);
  expect(manifest("googleapis-fetch", false).name).toBe("googleapis-fetch");
});
