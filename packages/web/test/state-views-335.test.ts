/** #335: what a Land page's cards decide, apart from how they print it (SYNTHETIC answers). */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { alertsBlock, alertsOf } from "../src/features/state/alerts.js";
import { countsOf, type KindCounts, landNowOf } from "../src/features/state/counts.js";
import { firstSentence, topKey, topReports } from "../src/features/state/first.js";
import { indexRowsOf } from "../src/features/state/index-page.js";
import { landRoads } from "../src/features/state/map.js";
import { landTripsOf } from "../src/features/state/rail.js";
import { reportsOf } from "../src/features/state/situations.js";
import { affectedStations } from "../src/features/state/stations.js";
import { busiestRoads } from "../src/features/state/traffic.js";
import { topWarnings, warningCount, warningsOf } from "../src/features/state/warnings.js";
import { weekOf } from "../src/features/state/week.js";
import { snapshotOf } from "./api-mock.js";

const NOW = new Date("2026-12-26T10:00:00Z");
const at = (h: number): string => new Date(NOW.getTime() + h * 3_600_000).toISOString();
const meta = { ...snapshotOf<{ meta: BlockRead["meta"] }>("listStateRoadConditions")!.meta, generatedAt: NOW.toISOString(), freshness: [], warnings: [], notesByFamily: {} } as unknown as BlockRead["meta"];
const read = (data: unknown, o: Partial<BlockRead> = {}): BlockRead => ({ data, meta, heldMs: 0, stale: false, ...o });
const counts = (closures: number, jams = 0, warnings = 0, roadworks = 0): KindCounts => ({ closures, jams, warnings, roadworks });
const report = (kind: string, from: number, more: Record<string, unknown> = {}) => ({ id: `${kind}${String(from)}`, kind, road: "A1", sourceFamily: "autobahn", headline: `A1 ${kind}`, validity: { from: at(from), until: at(from + 100) }, ...more });

describe("the roads now", () => {
  const roads = [{ road: "A1", ...counts(1, 2) }, { road: "A2", ...counts(0, 1, 0, 4) }];

  it("a current answer lights the lamp and sums its roads; an old one keeps its counts, its lamp unknown", () => {
    expect(landNowOf(read({ lamp: "yellow", roads }), NOW)).toMatchObject({ lamp: "amber", listing: true, counts: counts(1, 3, 0, 4) });
    expect(landNowOf(read({ lamp: "yellow", roads }, { stale: true }), NOW)).toMatchObject({ lamp: "unknown", listing: false, counts: counts(1, 3, 0, 4) });
    expect(landNowOf(read({ lamp: "red" }), NOW)).toMatchObject({ lamp: "unknown", listing: false, roads: null, counts: null });
  });

  it("a row that misses a count, or has one below zero, is no row", () => {
    expect(countsOf(counts(0, 0, 0, 0))).toEqual(counts(0));
    for (const bad of [null, { ...counts(1), jams: null }, { ...counts(1), jams: -1 }, { closures: 1 }]) expect(countsOf(bad)).toBeNull();
  });

  it("the sentence tells a failed answer, an old one, a missing source and nothing reported apart", () => {
    const of = (roads: unknown, stale = false, situations: readonly unknown[] = [], missingSources: readonly string[] = []): string =>
      firstSentence("de", "Bayern", landNowOf(read({ lamp: "green", ...(roads === null ? {} : { roads }), situations, roadStatus: { missingSources } }, { stale }), NOW));
    const none = [{ road: "A8", ...counts(0) }];
    const said = [of(null), of(none, true), of(none, false, [], ["autobahn"]), of(none), of([{ road: "A8", ...counts(1) }], false, [], ["autobahn"])];
    expect(new Set(said).size).toBe(5);
    expect(said[2]).toBe(BLOCKS_COPY.de.gap.note);
    expect(said[4]).toContain("Bayern");
    // a report no count holds is a report
    expect(of(none, false, [{ kind: "jam", validity: { from: "2026-01-01T00:00:00Z", until: null } }])).toBe("Autobahnen in Bayern: 1 Stau");
  });

  it("the most closed road stands first, then by jams, all reports and its number; one without a report is left out", () => {
    const rows = [{ road: "A10", ...counts(0, 1) }, { road: "A2", ...counts(0, 1) }, { road: "A3", ...counts(0, 0, 9) }, { road: "A4", ...counts(1) }, { road: "A5", ...counts(0) }, { road: "A6", ...counts(0, 1, 1) }];
    expect(busiestRoads(rows).map((r) => r.road)).toEqual(["A4", "A6", "A2", "A10", "A3"]);
  });
});

describe("the reports the first block names", () => {
  it("are the Autobahn GmbH's, a closure only while it is in force", () => {
    const top = topReports({ roads: read({ situations: [report("closure", -2), report("closure", 2), report("closure", -3, { sourceFamily: "x" }), report("roadworks", -1)] }), jams: read({ situations: [report("jam", -1, { lengthM: 1 }), report("jam", -2, { lengthM: 9 })] }) }, NOW);
    expect([top.closures.map((x) => x.id), top.jams.map((x) => x.id), top.roadworks.map((x) => x.id)]).toEqual([["closure-2"], ["jam-2", "jam-1"], ["roadworks-1"]]);
  });

  it("one on no stretch says in or near which municipality it is; an answer without one says none", () => {
    const near = { id: "16062008", name: "Ellrich", slug: "ellrich", district: "Nordhausen", inside: true, distanceM: 0 };
    const said = reportsOf(read({ situations: [near, { ...near, inside: false, distanceM: 1200 }, { ...near, name: null }, null, undefined].map((nearMunicipality) => report("jam", -1, { nearMunicipality })) })).map((x) => x.town("de").replace(/<[^>]+>/gu, ""));
    expect(said).toEqual(["in Ellrich", "bei Ellrich", "", "", ""]);
  });

  it("one without its publisher's title is remembered by its id and start, and not at all without both", () => {
    const [named, untitled, none] = reportsOf(read({ situations: [report("closure", -2), report("closure", -2, { headline: "", headlineBy: "viafrei" }), report("closure", 0, { id: null, headline: "", validity: {} })] }));
    expect(topKey("closure", named!)).toBe("closure|A1|A1 closure");
    expect(topKey("closure", untitled!)).toBe(`closure|A1|closure-2|${at(-2)}`);
    expect(topKey("closure", none!)).toBeNull();
  });
});

describe("the warnings", () => {
  const events = [1, 3, 2, 4].map((level) => ({ event: "X", level, cells: 1 }));
  it("the first block names the two highest from level 2 on", () => {
    expect(topWarnings(warningsOf(read({ events }))!).map((w) => w.level)).toEqual([4, 3]);
    expect(topWarnings([{ event: null, level: 1, cells: 1 }])).toEqual([]);
  });
  it("a jump has no number when the answer is missing, or lists none and is old", () => {
    const old = read({ events: [] }, { stale: true });
    expect([warningCount(null, null), warningCount(old, []), warningCount(read({}), []), warningCount(old, warningsOf(read({ events })))]).toEqual([null, null, 0, 4]);
  });
});

describe("the lists under the roads", () => {
  it("the week holds the roadworks that begin within seven days, the earliest first", () => {
    const situations = [report("roadworks", 100), report("roadworks", -1), report("roadworks", 169), report("jam", 5), report("roadworks", 5, { road: "A10" }), report("roadworks", 5, { road: "A2" }), report("roadworks", 6, { validity: null })];
    expect(weekOf(read({ situations }), NOW)?.map((x) => x.id + String((x as { road?: unknown }).road))).toEqual(["roadworks5A2", "roadworks5A10", "roadworks100A1"]);
    expect([weekOf(null, NOW), weekOf(read({}), NOW), weekOf(read({ situations: [] }), NOW)]).toEqual([null, null, []]);
  });

  it("the motorways under the map are the Land's, credited with their rows' sources, with every one when a row names none", () => {
    const rows = [{ road: "A10", states: ["05"], sourceFamily: "a" }, { road: "A2", states: ["05", "03"], sourceFamily: "b" }, { road: "A7", states: ["02"], sourceFamily: "c" }];
    expect(landRoads(read(rows), "05")).toEqual({ roads: ["A2", "A10"], families: new Set(["a", "b"]) });
    expect(landRoads(read([...rows, { road: "A3", states: ["05"] }]), "05").families).toBeNull();
    expect(landRoads(null, "05").roads).toEqual([]);
  });
});

describe("rail and public transport", () => {
  const area = (level: string, code: string, trips: number, late: number) => ({ level, code, name: code, trips, late, sourceFamily: level });
  it("a Land the answer withholds is left unsaid; no row at all, or a row without a trip, is none", () => {
    const own = (rows: unknown[]) => landTripsOf(read({ punctuality: rows }), "05")?.own;
    expect(own([area("nation", "de", 9, 1)])).toBe("unsaid");
    expect([own([]), own([area("land", "05", 0, 0)])]).toEqual(["none", "none"]);
    expect(own([area("land", "05", 9, 1)])).toMatchObject({ trips: 9, late: 1 });
    expect(landTripsOf(null, "05")).toBeNull();
  });
  it("the Land's towns stand by their share of late trips, those with few trips left out", () => {
    const t = landTripsOf(read({ punctuality: [area("city", "05111", 100, 10), area("city", "05315", 50, 20), area("city", "05999", 19, 19), area("city", "09162", 90, 80)] }), "05");
    expect([t?.towns.map((a) => a.code), t?.families]).toEqual([["05315", "05111"], new Set(["city"])]);
  });

  const station = (districtCode: string, late: number, families: unknown = ["f"]) => ({ slug: "koeln-hbf", name: "Köln Hbf", districtCode, late, cancelled: 0, departures: 9, alerts: 0, facilitiesOut: 0, families });
  it("the stations are the Land's own with a late or a cancelled departure, credited with their sources", () => {
    expect(affectedStations(read([station("05315", 2), station("09162", 5), station("05111", 0, ["g"])]), "05")).toMatchObject({ rows: [{ name: "Köln Hbf" }], families: new Set(["f"]) });
    expect(affectedStations(read([station("05315", 2, null)]), "05")?.families).toBeNull();
    expect(affectedStations(read([]), "05")).toEqual({ rows: [], families: null });
    expect(affectedStations(read({}), "05")).toBeNull();
  });

  it("five alerts are shown, the others counted, at most six lines each", () => {
    const alert = { header: "Störung", lines: ["1", "2", 3, "4", "5", "6", "7", "8"], until: "gestern", sourceFamilies: ["f"] };
    const a = alertsOf(read({ alerts: Array.from({ length: 7 }, () => alert), total: 9 }));
    expect([a?.shown.length, a?.more, a?.shown[0]?.lines, a?.shown[0]?.until]).toEqual([5, 4, ["1", "2", "4", "5", "6", "7"], null]);
    expect(alertsOf(read({ alerts: [] }))).toEqual({ shown: [], more: 0 });
    expect(alertsOf(read(null))).toBeNull();
  });

  it("the source of an alert shown is credited, one of an alert not shown is not", () => {
    const [own] = meta.attribution;
    if (own === undefined) throw new Error("no recorded attribution");
    const credited = { ...meta, attribution: [{ ...own, family: "shown", text: "© SHOWN" }, { ...own, family: "hidden", text: "© HIDDEN" }] };
    const alerts = ["shown", "shown", "shown", "shown", "shown", "hidden"].map((f) => ({ header: "Störung", sourceFamilies: [f] }));
    const html = alertsBlock("de", "05", read({ alerts }, { meta: credited }), NOW);
    expect([html.includes("© SHOWN"), html.includes("© HIDDEN")]).toEqual([true, false]);
  });
});

describe("the index", () => {
  it("a Land that did not answer, or whose answer is old, is unknown and has no counts", () => {
    const roads = [{ road: "A1", ...counts(1) }];
    const rows = indexRowsOf([read({ lamp: "red", roads }), null, read({ lamp: "red", roads }, { stale: true }), read({ lamp: "green" })]);
    expect(rows).toHaveLength(16);
    expect(rows.slice(0, 5).map((r) => [r.code, r.lamp, r.counts?.closures ?? null])).toEqual([["01", "red", 1], ["02", "unknown", null], ["03", "unknown", null], ["04", "green", null], ["05", "unknown", null]]);
  });
});
