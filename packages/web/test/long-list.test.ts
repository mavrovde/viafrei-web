/** `blocks/long-list.ts` on the Land page: its longest jams, its oldest closures and its week are chosen from the whole lists, or say that entries may be missing. */
import { all, text } from "@viafrei/design/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiCache } from "../src/api/cache.js";
import { asOneRead, type LongListRead, readLongList } from "../src/blocks/long-list.js";
import type { BlockRead } from "../src/blocks/common.js";
import { readStateParts } from "../src/features/state/read.js";
import { longClosures, longestJams } from "../src/features/state/situations.js";
import { longBlock } from "../src/features/state/traffic.js";
import { weekBlock, weekOf } from "../src/features/state/week.js";
import { SETTINGS } from "../src/lib/settings.js";
import { credit, hours, NOON } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const NOTE = "Diese Liste ist nicht vollständig: Hier können weitere Einträge fehlen.";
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
    expect([r?.meta.attribution.map((a) => a.family), r?.meta.notes.condition, Object.keys(r?.meta.notesByFamily ?? {}), r?.stale]).toEqual([["a", "b"], ["a", "b"], ["a", "b"], true]);
  });
  it("a row of two pages is as the page read last states it; the whole is as old as its oldest page", () => {
    const at = (time: string, heldMs: number, headline: string): BlockRead => {
      const p = page("a", ["1"]);
      return { ...p, heldMs, data: { situations: [{ id: "1", sourceFamily: "a", headline }] }, meta: { ...p.meta, generatedAt: time, freshness: [{ family: "a", dataAsOf: time, ageS: 0, staleAfterS: 900, stale: false }] as unknown as NonNullable<BlockRead["meta"]["freshness"]> } };
    };
    const [old, fresh] = [at("2026-12-01T10:00:00Z", 600_000, "alt"), at("2026-12-01T10:09:00Z", 60_000, "neu")];
    for (const pages of [[old, fresh], [fresh, old]]) {
      const r = asOneRead({ pages, cut: false });
      expect((r?.data as { readonly situations: readonly Row[] }).situations.map((x) => x["headline"])).toEqual(["neu"]);
      expect([r?.meta.generatedAt, r?.heldMs, r?.meta.freshness?.map((f) => f.dataAsOf)]).toEqual(["2026-12-01T10:00:00Z", 600_000, ["2026-12-01T10:00:00Z"]]);
    }
  });
});

describe("the time of a long list", () => {
  afterEach(() => void vi.useRealTimers());
  /** A list of many pages, each answered `ms` after it was asked; the times its reads were given. */
  const slowly = async (ms: number, timeoutMs?: number): Promise<{ readonly given: readonly unknown[]; readonly read: LongListRead }> => {
    vi.useFakeTimers({ now: NOON });
    const given: unknown[] = [];
    const read = await readLongList("/v1/germany", { reads: 9, timeoutMs }, ({ time }) => {
      given.push(time.timeoutMs);
      vi.setSystemTime(Date.now() + ms);
      return Promise.resolve({ data: {}, meta: { nextCursor: "1" }, heldMs: 0, stale: false } as unknown as BlockRead);
    });
    return { given, read };
  };
  it("is one for all its reads: each later one has what is left, and none starts with too little", async () => {
    expect(SETTINGS.longListMs).toBe(1000);
    expect((await slowly(300, 2000)).given).toEqual([2000, 700, 400]);
    expect((await slowly(300)).given).toEqual([undefined, 700, 400]);
    expect((await slowly(300, 700)).given).toEqual([700, 400]);
  });
  it("spent by the first answer, no further read is made and the list is cut", async () => {
    const { given, read } = await slowly(900, 2000);
    expect([given, read.pages?.length, read.cut]).toEqual([[2000], 1, true]);
  });
  it("no first page is no answer; a later one that did not come leaves those read, cut", async () => {
    const from = (...pages: readonly (BlockRead | null)[]) => {
      const left = [...pages];
      return readLongList("/v1/germany", { reads: 3 }, () => Promise.resolve(left.shift() ?? null));
    };
    const one = { data: {}, meta: { nextCursor: "1" }, heldMs: 1, stale: false } as unknown as BlockRead;
    expect(asOneRead(await from(null))).toBeNull();
    expect(await from(one, null)).toMatchObject({ pages: [{ heldMs: 1 }], cut: true });
  });
});
