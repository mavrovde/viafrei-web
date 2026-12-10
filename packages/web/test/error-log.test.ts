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
import { formatLogLine, logFragmentFailure, logLine, setLogSink } from "../src/lib/log.js";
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
    const line = formatLogLine(40, { kind: "fragment_upstream", key: "/internal/place/suggest", status: 502, ms: 12 }, "a digest fragment could not be used", () => 1);
    expect(line.endsWith("\n")).toBe(true);
    expect(JSON.parse(line)).toEqual({ level: 40, time: 1, kind: "fragment_upstream", key: "/internal/place/suggest", status: 502, ms: 12, msg: "a digest fragment could not be used" });
  });
  it("keys a page by its route template, never by a value", () => {
    expect(routeTemplate("/de/ort/[slug]")).toBe("/de/ort/:slug");
    expect(routeTemplate("/[lang]/motorway/[...road]")).toBe("/:lang/motorway/:road");
  });
});

describe("a digest fragment that did not arrive (#741)", () => {
  it("#1310 H: a fragment path of 32 characters and more is the key, unmasked; a token in a segment is still masked", () => {
    logFragmentFailure("http://digest:8791/internal/motorway/a1/exit-84-dortmund-unna?lang=nl&map=other", null, "timeout after 2000 ms", 2001);
    logFragmentFailure("http://digest:8791/internal/station/a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0/area", 504, "HTTP 504", 12);
    expect(lines.map((l) => (JSON.parse(l) as Record<string, unknown>)["key"])).toEqual(["/internal/motorway/a1/exit-84-dortmund-unna", "/internal/station/<token>/area"]);
    expect(lines.join("\n")).not.toContain("a1B2c3D4e5F6");
  });
  it("2.6.19: a long slug of our own is kept whole; a long value that mixes letters and digits in a word is not", () => {
    logFragmentFailure("http://digest:8791/internal/exit/A40/exit-26-gelsenkirchen-ueckendorf-sued/area", null, "timeout after 2000 ms", 1962);
    logFragmentFailure("http://digest:8791/internal/charging/ladenetz-ruesselsheim-kaufland-100a/area", null, "timeout after 2000 ms", 2003);
    logFragmentFailure("http://digest:8791/internal/station/k3j9q2m8-v7n4p1z6-r5t0w8y2-q2m8v7n4-abcd/area", null, "timeout after 2000 ms", 2001);
    expect(lines.map((l) => (JSON.parse(l) as Record<string, unknown>)["key"])).toEqual([
      "/internal/exit/A40/exit-26-gelsenkirchen-ueckendorf-sued/area",
      "/internal/charging/ladenetz-ruesselsheim-kaufland-100a/area",
      "/internal/station/<token>/area",
    ]);
  });
  it("2.6.19 review B1: a slug-shaped value is kept only at the slug position of our own fragment key", () => {
    for (const p of [
      "/x/abcdefghijklmnop-qrstuvwxyzabcdefghij",
      "/x/ghp-abcdefghijklmnopqrstuvwxyzabcdefgh",
      "/x/whsec-abcdefghijklmnopqrstuvwxyz",
      "/reset/correct-horse-battery-staple-orange-violin",
      "/internal/exit/A40/area/correct-horse-battery-staple-orange-violin",
      "/internal/charging/x/correct-horse-battery-staple-orange-violin",
      "/elsewhere/charging/correct-horse-battery-staple-orange-violin",
      "/internal/charging/abcdefghijklmnopqrstuvwxyzabcdefghijkl-ab/area",
      "/internal/charging/xoxb-1234-5678-abcdefghijklmnopqrstuvwx/area",
    ]) logFragmentFailure(`http://digest:8791${p}`, null, "timeout after 2000 ms", 2001);
    logLine(40, { kind: "x", key: "/internal/charging/correct-horse-battery-staple-orange-violin/area" }, "a line that is not a fragment's");
    const keys = lines.map((l) => (JSON.parse(l) as Record<string, unknown>)["key"]);
    expect(keys).toEqual([
      "/x/<token>", "/x/<token>", "/x/<token>", "/reset/<token>",
      "/internal/exit/A40/area/<token>", "/internal/charging/x/<token>", "/elsewhere/charging/<token>",
      "/internal/charging/<token>/area", "/internal/charging/<token>/area",
      "/internal/charging/<token>/area",
    ]);
  });
  it("2.6.19 review r2 N5: a slug that would not fit the key whole is not cut — the key is the general one", () => {
    logFragmentFailure("http://digest:8791/internal/exit/A40/exit-26-gelsenkirchen-ueckendorf-sued-nord/area", null, "timeout after 2000 ms", 2001);
    logFragmentFailure("http://digest:8791/internal/charging/ladenetz-ruesselsheim-kaufland-100a/area", null, "timeout after 2000 ms", 2001);
    expect(lines.map((l) => (JSON.parse(l) as Record<string, unknown>)["key"])).toEqual([
      "/internal/exit/A40/<token>/area",
      "/internal/charging/ladenetz-ruesselsheim-kaufland-100a/area",
    ]);
  });
  it("an address that does not parse is keyed by nothing rather than by itself", () => {
    logFragmentFailure(`not a url ${ALL}`, null, "boom", 1);
    expect(JSON.parse(lines[0] ?? "")).not.toHaveProperty("key");
    expect(leaks(lines)).toEqual([]);
  });
});
