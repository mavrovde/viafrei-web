/**
 * viafrei-web#53: the facts recorded from the app's source (`fixtures/app-facts.json`) are whole, come from the app
 * release this repository pins, carry nothing private, and the recorder refuses a fact that does not hold.
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { compiledOf, record } from "../scripts/record-app-facts.js";
import { APP_FACTS, appFacts, appSource } from "./app-source.js";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../../..");

function walk(d: string): string[] {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe("the facts recorded from the app's source (#53)", () => {
  it("come from the app release images.pin names as digest", () => {
    const pinned = /^digest\s+ghcr\.io\/mavrovde\/viafrei-app:(\d+\.\d+\.\d+)@sha256:[0-9a-f]{64}$/mu.exec(readFileSync(join(REPO, "images.pin"), "utf8"));
    expect(APP_FACTS.app).toBe(`viafrei-app ${pinned?.[1] ?? "?"}`);
    expect(APP_FACTS.recorded).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
  });

  it("name each module's compiled file and its sha256, and record at least one fact of each", () => {
    for (const [source, f] of Object.entries(APP_FACTS.files)) {
      expect(f.compiled, source).toBe(compiledOf(source));
      expect(f.sha256, source).toMatch(/^[0-9a-f]{64}$/u);
      expect(f.contains.length + Object.keys(f.within ?? {}).length + (f.absent ?? []).length, source).toBeGreaterThan(0);
    }
  });

  it("cover every app source module a test reads (place-asks.test.ts is not run here: vitest.config.ts)", () => {
    const named = new Set<string>();
    for (const f of walk(join(REPO, "packages/web/test")).filter((p) => p.endsWith(".ts") && !p.endsWith("place-asks.test.ts") && !p.endsWith("app-facts.test.ts"))) {
      for (const m of readFileSync(f, "utf8").matchAll(/"(?:\.\.\/)*(packages\/(?:digest|ingest)\/src\/[^"]+\.ts)"/gu)) named.add(m[1]!);
    }
    expect(named.size).toBeGreaterThan(10);
    expect([...named].sort()).toEqual(Object.keys(APP_FACTS.files).sort());
  });

  it("carry no issue number, repository name or account of the private projects", () => {
    const text = readFileSync(join(REPO, "packages/web/test/fixtures/app-facts.json"), "utf8");
    expect(text).not.toMatch(/#\d|github\.com|mavrovde|viafrei-(?:infra|ingestor|database|api|mcp)\b/u);
  });

  it("serve a module's excerpts one per line, leave other paths to the test, and refuse a module never recorded", () => {
    expect(appSource("packages/ingest/src/platform/mcp-usage.ts")).toBe("export const MCP_USAGE_HOURLY_DAYS = 90;\nexport const MCP_USAGE_CLIENTS");
    expect(appSource("../../packages/ingest/src/platform/mcp-usage.ts")).toBe(appSource("packages/ingest/src/platform/mcp-usage.ts"));
    expect(appSource("packages/web/src/lib/log.ts")).toBeUndefined();
    expect(() => appFacts("packages/digest/src/nowhere.ts")).toThrow(/no facts recorded/u);
  });
});

describe("the recorder", () => {
  const root = mkdtempSync(join(tmpdir(), "app-facts-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "packages/digest/dist/src/x"), { recursive: true });
  writeFileSync(join(root, "packages/digest/dist/src/x/m.js"), "export const A = 1;\nfunction f(a) {\n    return a; // console.log\n}\n");
  const spec = (facts: object): Parameters<typeof record>[3] =>
    ({ app: "viafrei-app 0.0.0", recorded: "2000-01-01", files: { "packages/digest/src/x/m.ts": { contains: [], ...facts } } }) as unknown as Parameters<typeof record>[3];

  it("writes the compiled path and sha256 when every fact holds (a pattern only in a comment is absent)", () => {
    const { out, misses } = record(root, "viafrei-app 1.2.3", "2026-12-17", spec({ contains: ["export const A = 1;"], within: { f: ["return a;"] }, absent: ["console\\."] }));
    expect(misses).toEqual([]);
    expect(out.app).toBe("viafrei-app 1.2.3");
    expect(out.files["packages/digest/src/x/m.ts"]).toMatchObject({ compiled: "packages/digest/dist/src/x/m.js", sha256: expect.stringMatching(/^[0-9a-f]{64}$/u) });
  });

  it("names each fact that does not hold", () => {
    const { misses } = record(root, "viafrei-app 1.2.3", "2026-12-17", spec({ contains: ["B = 2"], within: { f: ["A = 1"] }, absent: ["return"] }));
    expect(misses).toHaveLength(3);
  });

  it("maps ingest to dist/ and digest to dist/src/", () => {
    expect(compiledOf("packages/ingest/src/a/b.ts")).toBe("packages/ingest/dist/a/b.js");
    expect(compiledOf("packages/digest/src/a/b.ts")).toBe("packages/digest/dist/src/a/b.js");
    expect(() => compiledOf("packages/web/src/a.ts")).toThrow();
  });
});
