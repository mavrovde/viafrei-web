/**
 * viafrei-web#53: the facts recorded from the app's source (`fixtures/app-facts.json`) are whole, come from the app
 * release this repository pins, carry nothing private, and the recorder refuses a fact that does not hold.
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { compiledOf, functionBody, main, record, stripComments } from "../scripts/record-app-facts.js";
import { APP_FACTS, appFacts, appSource } from "./app-source.js";
import { APP_REFERENCE_RELEASE, recording } from "./app-reference.js";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../../..");

function walk(d: string): string[] {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe("the facts recorded from the app's source (#53)", () => {
  it("come from the app release the recorded answers come from (test/app-reference.ts)", () => {
    expect(APP_FACTS.app).toBe(APP_REFERENCE_RELEASE);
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

// Only while recording (scripts/record-app-reference.sh, which extracts the retired app for that run alone): a
// hand-made or stale fact fails here. A test run reads no app (#53), so it skips this block.
// cross-repo(viafrei-app): the retired app's compiled packages, read by a recording run alone
describe.runIf(recording())("the facts against the extracted app (review of 1e8d960f)", () => {
  const extracted = (): ReturnType<typeof record> => record(join(REPO, ".pinned/app"), APP_FACTS.app, APP_FACTS.recorded, APP_FACTS);
  it("every recorded fact holds in .pinned/app", () => {
    expect(extracted().misses).toEqual([]);
  });
  it("every module's compiled bytes are the ones recorded (sha256)", () => {
    const { out } = extracted();
    for (const [source, f] of Object.entries(APP_FACTS.files)) expect(out.files[source]?.sha256, source).toBe(f.sha256);
    expect(out).toEqual(APP_FACTS);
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

  it("strips block and line comments in one pass, and keeps an unclosed block's text", () => {
    expect(stripComments("a /* b\n c */ d // e\nf // g")).toBe("a  d \nf ");
    expect(stripComments("x // a /* b\ny */ z")).toBe("x \ny */ z");
    expect(stripComments("x /* never closed")).toBe("x /* never closed");
    expect(stripComments("plain")).toBe("plain");
  });

  it("reads a function from its opener to its own closing brace line, or nothing", () => {
    const t = "function g() {\n  return 1;\n}\nfunction f(a) {\n  if (a) {\n    return a;\n  }\n}\nexport {};\n";
    expect(functionBody(t, "f")).toBe("function f(a) {\n  if (a) {\n    return a;\n  }\n}\n");
    expect(functionBody(t, "h")).toBeUndefined();
    expect(functionBody("function f() { return 1; }", "f")).toBeUndefined();
  });

  it("the CLI: a usage error is 64, a fact that does not hold is 1 and writes nothing, every fact holding writes the fixture", () => {
    const fixture = join(root, "facts.json");
    const text = JSON.stringify(spec({ contains: ["export const A = 1;"] }));
    writeFileSync(fixture, text);
    expect(main([], fixture, "2026-12-17").code).toBe(64);
    expect(main([root, "1.2"], fixture, "2026-12-17").code).toBe(64);
    writeFileSync(fixture, JSON.stringify(spec({ contains: ["B = 2"] })));
    const miss = main([root, "1.2.3"], fixture, "2026-12-17");
    expect(miss.code).toBe(1);
    expect(miss.err).toEqual(['packages/digest/src/x/m.ts: does not contain "B = 2"']);
    expect(readFileSync(fixture, "utf8")).toBe(JSON.stringify(spec({ contains: ["B = 2"] })));
    writeFileSync(fixture, text);
    const ok = main([root, "1.2.3"], fixture, "2026-12-17");
    expect(ok).toEqual({ code: 0, out: ["recorded 1 modules of viafrei-app 1.2.3"], err: [] });
    expect(JSON.parse(readFileSync(fixture, "utf8"))).toMatchObject({ app: "viafrei-app 1.2.3", recorded: "2026-12-17" });
  });

  it("maps ingest to dist/ and digest to dist/src/", () => {
    expect(compiledOf("packages/ingest/src/a/b.ts")).toBe("packages/ingest/dist/a/b.js");
    expect(compiledOf("packages/digest/src/a/b.ts")).toBe("packages/digest/dist/src/a/b.js");
    expect(() => compiledOf("packages/web/src/a.ts")).toThrow();
  });
});
