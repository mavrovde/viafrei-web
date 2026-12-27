/** The API cache's modules: small, reached through one door, and without a circle among them. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "../src");
const MODULES = readdirSync(join(SRC, "api/cache"));
const textOf = (f: string): string => readFileSync(join(SRC, "api/cache", f), "utf8");
/** The modules a module of the folder imports from it, types included. */
const importsOf = (f: string): string[] => [...textOf(f).matchAll(/from "\.\/([\w-]+)\.js"/gu)].map((m) => `${m[1]!}.ts`);

describe("the API cache's modules", () => {
  it("hold at most 250 lines each", () => {
    expect(MODULES.length).toBeGreaterThan(10);
    expect(MODULES.filter((f) => textOf(f).split("\n").length > 250)).toEqual([]);
  });
  it("import no module that leads back to them, nor the door in front of them", () => {
    const circles: string[] = [];
    const walk = (f: string, way: readonly string[]): void => {
      if (way.includes(f)) circles.push([...way.slice(way.indexOf(f)), f].join(" > "));
      else for (const next of importsOf(f)) walk(next, [...way, f]);
    };
    for (const f of MODULES) walk(f, []);
    expect(circles).toEqual([]);
    expect(MODULES.filter((f) => /from "\.\.\/cache\.js"/u.test(textOf(f)))).toEqual([]);
  });
  it("are reached by the site's other code through `api/cache.ts` alone", () => {
    const around = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.(?:ts|astro|svelte)$/u.test(f) && f !== "api/cache.ts" && !f.startsWith("api/cache/"));
    expect(around.length).toBeGreaterThan(200);
    expect(around.filter((f) => /from "[^"]*api\/cache\//u.test(readFileSync(join(SRC, f), "utf8")))).toEqual([]);
  });
});
