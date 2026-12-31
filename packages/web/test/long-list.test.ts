/** `blocks/long-list.ts` on the Land page: its longest jams, its oldest closures and its week are chosen from the whole lists, or say that entries may be missing. */
import { all, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { ApiCache } from "../src/api/cache.js";
import { asOneRead, readLongList } from "../src/blocks/long-list.js";
import type { BlockRead } from "../src/blocks/common.js";
import { readStateParts } from "../src/features/state/read.js";
import { longClosures, longestJams } from "../src/features/state/situations.js";
import { longBlock } from "../src/features/state/traffic.js";
import { weekBlock, weekOf } from "../src/features/state/week.js";
import { SETTINGS } from "../src/lib/settings.js";
import { credit, hours, NOON } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const NOTE = "Nicht jede Quelle hat gerade geantwortet";
const row = (kind: string, i: number, o: Row): Row => ({ id: `${kind}${String(i)}`, kind, road: `A${String(1 + (i % 9))}`, sourceFamily: "autobahn", headline: `Meldung ${String(i)}`, headlineBy: "publisher", textLanguage: "de", description: null, subtitle: null, lanes: null, delayMin: null, lengthM: null, position: null, direction: "unknown", location: null, validity: { from: hours(-1), until: null }, ...o });

/** The API over these rows, a hundred at a time in the order given; `min_age_h` as it reads it. */
function api(rows: readonly Row[]): { readonly cache: ApiCache; readonly asked: Row[] } {
  const asked: Row[] = [];
  const get = (path: string, q: Row): unknown => {
    if (!path.endsWith("/road-conditions")) return Promise.resolve({ state: "error", why: "given-up" });
    asked.push(q);
    const age = (x: Row): number => (NOON.getTime() - Date.parse((x["validity"] as { readonly from: string }).from)) / 3_600_000;
    const kept = rows.filter((x) => x["kind"] === q["kinds"] && (q["min_age_h"] === undefined || age(x) >= Number(q["min_age_h"])));
    const from = Number(q["cursor"] ?? 0);
    const more = from + 100 < kept.length;
    return Promise.resolve({ state: "fresh", ageMs: 0, envelope: { data: { situations: kept.slice(from, from + 100) }, meta: { generatedAt: NOON.toISOString(), attribution: [credit("autobahn")], notes: { condition: [], purpose: [] }, page: { limit: 100, hasMore: more, nextCursor: more ? String(from + 100) : null } } } });
  };
  return { asked, cache: { get } as unknown as ApiCache };
}
const parts = (a: { readonly cache: ApiCache }) => readStateParts(a.cache, "de", "05", {}, undefined, NOON);

describe("a Land with more reports than one answer holds", () => {
  it("names its longest jams, though they stand last", async () => {
    const { jams } = await parts(api(Array.from({ length: 250 }, (_, i) => row("jam", i, { lengthM: 100 + i }))));
    expect(longestJams(jams).map((j) => j.lengthM)).toEqual([349, 348, 347, 346, 345]);
    expect(jams?.cut).toBe(false);
  });
  it("names its oldest closures in two reads, by the hours they stand", async () => {
    const a = api(Array.from({ length: 700 }, (_, i) => row("closure", i, { validity: { from: hours(-30 - ((i * 37) % 700) * 12), until: null } })));
    const { long } = await parts(a);
    expect(longClosures(long ?? null, NOON).map((c) => (NOON.getTime() - c.since.getTime()) / 3_600_000)).toEqual([699, 698, 697, 696, 695].map((k) => 30 + k * 12));
    expect(a.asked.filter((q) => q["kinds"] === "closure")).toHaveLength(2);
    expect(longBlock("de", long ?? null, NOON)).not.toContain(NOTE);
  });
  it("lists every works of its week; one list too long to be read says that entries may be missing", async () => {
    const works = (n: number): readonly Row[] => Array.from({ length: n }, (_, i) => row("roadworks", i, { severity: "minor", validity: { from: hours(1 + (i % 100)), until: hours(200) } }));
    const whole = (await parts(api(works(250)))).week ?? null;
    expect([weekOf(whole, NOON)?.length, weekBlock("de", "05", whole, NOON).includes(NOTE)]).toEqual([250, false]);
    const cut = (await parts(api(works(100 * SETTINGS.stateListReads + 1)))).week ?? null;
    expect(weekBlock("de", "05", cut, NOON)).toContain(NOTE);
  });
  it("a cut list with nothing to show is not said to be empty", () => {
    const none: BlockRead & { readonly cut: boolean } = { data: { situations: [] }, meta: { requestId: "", generatedAt: NOON.toISOString(), language: "de", asOf: null, attribution: [], notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {} }, heldMs: 0, stale: false, cut: true };
    expect(all(longBlock("de", none, NOON), "p").map(text).join()).toContain(NOTE);
    expect(weekBlock("de", "05", none, NOON)).toContain(NOTE);
    expect(longBlock("de", { ...none, cut: false }, NOON)).toBe("");
  });
});

describe("several pages as one answer", () => {
  const page = (family: string, ids: readonly string[], nextCursor?: string): BlockRead => ({
    data: { situations: ids.map((id) => ({ id, sourceFamily: family })) },
    meta: { requestId: "", generatedAt: "", language: "de", asOf: null, attribution: [credit(family)], notes: { condition: [family], purpose: [] }, warnings: [], notesByFamily: { [family]: { condition: [family], purpose: [] } }, ...(nextCursor === undefined ? {} : { nextCursor }) } as BlockRead["meta"],
    heldMs: ids.length,
    stale: family === "b",
  });
  it("holds each row once, with the credit and the note of every page's sources", () => {
    const r = asOneRead({ pages: [page("a", ["1", "2"]), page("b", ["3"]), page("a", ["2", "4"])], cut: false });
    expect((r?.data as { readonly situations: readonly Row[] }).situations.map((x) => x["id"])).toEqual(["1", "2", "3", "4"]);
    expect([r?.meta.attribution.map((a) => a.family), r?.meta.notes.condition, Object.keys(r?.meta.notesByFamily ?? {}), r?.stale, r?.heldMs]).toEqual([["a", "b"], ["a", "b"], ["a", "b"], true, 2]);
  });
  it("no first page is no answer; a later one that did not come leaves those read, cut", async () => {
    const list = { first: 0, fewest: 0, most: 0, shown: 0, reads: 3, hoursOf: () => [] };
    const from = (...pages: readonly (BlockRead | null)[]) => {
      const left = [...pages];
      return readLongList("/v1/germany", list, () => Promise.resolve(left.shift() ?? null));
    };
    expect(asOneRead(await from(null))).toBeNull();
    expect(await from(page("a", ["1"], "1"), null)).toMatchObject({ pages: [{ heldMs: 1 }], cut: true });
  });
});
