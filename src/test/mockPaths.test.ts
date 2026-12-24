import { existsSync, readdirSync, readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

// The type checker does not look inside vi.mock("…"): a path left behind by a
// move would silently mock nothing.
describe("mocked module paths", () => {
  it("all point at a file", () => {
    const missing: string[] = [];
    for (const file of readdirSync("src", { recursive: true, encoding: "utf-8" })) {
      if (!/\.tsx?$/.test(file)) continue;
      const source = readFileSync(path.join("src", file), "utf-8");
      for (const [, spec] of source.matchAll(/vi\.(?:mock|doMock|importActual)(?:<[^()]*>)?\(\s*["']((?:@\/|\.)[^"']*)["']/g)) {
        const base = spec.startsWith("@/")
          ? path.join("src", spec.slice(2))
          : path.join("src", path.dirname(file), spec);
        const found = ["", ".ts", ".tsx", ".js", "/index.ts"].some((ext) => existsSync(base + ext));
        if (!found) missing.push(`${file}: ${spec}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
