/**
 * What the browser is sent: the scripts the build bundles for it (`<script>` with an import in a component) and the
 * modules they reach. The server's settings, with a note for each, stay on the server: the consent script carried the
 * whole table to every visitor until 2026-12-25.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "../src");
/** The files a module takes values from; a type is gone after the build. */
function importsOf(file: string, code: string): string[] {
  return [...code.matchAll(/(?:import|export)\s+(?!type\b)(?:\{([^}]*)\}|[\w*\s]+)?\s*(?:from\s*)?["'](\.[^"']+)["']/gu)]
    .filter((m) => m[1] === undefined || m[1].split(",").some((n) => n.trim() !== "" && !/^type\s/u.test(n.trim())))
    .map((m) => resolve(dirname(file), (m[2] ?? "").replace(/\.js$/u, ".ts")));
}
/** Every module a client script reaches, with the one that takes it. */
function reached(start: readonly string[]): Map<string, string> {
  const by = new Map(start.map((f) => [f, "the page"]));
  for (const file of by.keys()) {
    if (!existsSync(file)) continue;
    for (const next of importsOf(file, readFileSync(file, "utf8"))) if (!by.has(next)) by.set(next, relative(SRC, file));
  }
  return by;
}
const starts = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".astro"))
  .flatMap((f) => {
    const page = join(SRC, f);
    const body = readFileSync(page, "utf8").replace(/^---[\s\S]*?\n---/u, "");
    return body.split("<script").slice(1).flatMap((s) => importsOf(page, s.split("</script>")[0] ?? ""));
  });

describe("the scripts the browser is sent", () => {
  it("reach no module of the server's settings", () => {
    const by = reached(starts);
    expect(starts.length).toBeGreaterThan(0);
    expect(by.size).toBeGreaterThan(5);
    expect(by.get(join(SRC, "lib/settings.ts")), "takes the settings into the browser's script").toBeUndefined();
  });
});
