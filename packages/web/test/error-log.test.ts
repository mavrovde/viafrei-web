/**
 * The site shell's error lines (#741) against the ONE planted corpus
 * (`scripts/fixtures/log-collect/`, data-steward ruling T14), and the mask
 * copy held byte-identical to the ingest original it was copied from — the
 * shell may import no workspace that holds a database
 * (`scripts/check_web_boundary.sh`), so it carries its own copy, and a copy
 * that drifted would be a second, weaker rule nobody reviewed.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatLogLine, logFragmentFailure, setLogSink } from "../src/lib/log.js";
import { routeTemplate } from "../src/lib/log-mask.js";

const FIXTURES = new URL("../../../scripts/fixtures/log-collect/", import.meta.url);
type Needle = { readonly name: string; readonly plant: string; readonly forbidden: readonly string[] };
const needles: readonly Needle[] = readFileSync(new URL("needles.tsv", FIXTURES), "utf8")
  .split("\n")
  .filter((l) => l !== "" && !l.startsWith("#"))
  .map((l) => {
    const [name = "", plant = "", forbidden = ""] = l.split("\t");
    return { name, plant, forbidden: forbidden === "" ? [plant] : forbidden.split("|") };
  });
const ALL = needles.map((n) => n.plant).join(" | ");
const leaks = (lines: readonly string[]): string[] => needles.flatMap((n) => n.forbidden.filter((f) => lines.some((l) => l.includes(f))).map((f) => `${n.name}: ${f}`));

let lines: string[] = [];
let restore: () => void = () => undefined;
beforeEach(() => {
  lines = [];
  restore = setLogSink((l) => { lines.push(l); });
});
afterEach(() => {
  restore();
  vi.useRealTimers();
});


describe("the mask copy (#741)", () => {
  // cross-repo(viafrei): a byte-for-byte copy of an ingest SOURCE file; the released image ships it compiled, so the one-source check belongs to viafrei, which holds both until the copy is retired (viafrei-web#2, docs/moved-from-viafrei.md)
  it.skip("is byte-identical to packages/ingest/src/platform/log-mask.ts", () => {
    const original = readFileSync(new URL("../../../.pinned/app/packages/ingest/dist/platform/log-mask.js", import.meta.url), "utf8");
    const copy = readFileSync(new URL("../src/lib/log-mask.ts", import.meta.url), "utf8");
    expect(copy === original, "packages/web/src/lib/log-mask.ts drifted from the ingest original — copy it again").toBe(true);
  });
});

describe("formatLogLine (#741)", () => {
  it.each(needles.map((n) => [n.name, n] as const))("a %s in the message, the key or the error never reaches the line", (_name, n) => {
    const line = formatLogLine(50, { kind: "ssr_exception", key: `/de/${n.plant}`, status: 500, ms: 3, err: new Error(`render failed ${n.plant}`) }, `page ${n.plant}`);
    expect(leaks([line]).filter((l) => l.startsWith(`${n.name}:`))).toEqual([]);
    expect(JSON.parse(line)).toMatchObject({ level: 50, kind: "ssr_exception", status: 500, ms: 3, err: { name: "Error" } });
  });
  it("is one JSON line carrying only the closed list of fields", () => {
    const line = formatLogLine(40, { kind: "fragment_upstream", key: "/v1/spot", status: 502, ms: 12 }, "a digest fragment could not be used", () => 1);
    expect(line.endsWith("\n")).toBe(true);
    expect(JSON.parse(line)).toEqual({ level: 40, time: 1, kind: "fragment_upstream", key: "/v1/spot", status: 502, ms: 12, msg: "a digest fragment could not be used" });
  });
  it("keys a page by its route template, never by a value", () => {
    expect(routeTemplate("/de/ort/[slug]")).toBe("/de/ort/:slug");
    expect(routeTemplate("/[lang]/motorway/[...road]")).toBe("/:lang/motorway/:road");
  });
});

describe("a read that did not arrive (#741)", () => {
  it("keys the read by its path; a token in a segment is masked, the query never written", () => {
    logFragmentFailure("http://api:8080/v1/spot?lang=de&at=50.9%2C6.9", 502, "HTTP 502", 12);
    logFragmentFailure("http://api:8080/v1/station/a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0/area", null, "timeout after 2000 ms", 2001);
    logFragmentFailure("http://api:8080/v1/x/correct-horse-battery-staple-orange-violin", null, "timeout after 2000 ms", 2001);
    expect(lines.map((l) => (JSON.parse(l) as Record<string, unknown>)["key"])).toEqual(["/v1/spot", "/v1/station/<token>/area", "/v1/x/<token>"]);
    expect(lines.map((l) => (JSON.parse(l) as Record<string, unknown>)["kind"])).toEqual(["fragment_upstream", "fragment_timeout", "fragment_timeout"]);
    expect(lines.join("\n")).not.toMatch(/a1B2c3D4e5F6|correct-horse|lang=de/u);
  });
  it("an address that does not parse is keyed by nothing rather than by itself", () => {
    logFragmentFailure(`not a url ${ALL}`, null, "boom", 1);
    expect(JSON.parse(lines[0] ?? "")).not.toHaveProperty("key");
    expect(leaks(lines)).toEqual([]);
  });
});
