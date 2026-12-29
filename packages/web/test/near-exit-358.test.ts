/**
 * An exit page's part of the motorway's lists (viafrei-web#358; `features/motorway/near-exit.ts`): the rows within the
 * reach, the nearest first; never an empty list where the road has rows; a row that says no place stays. What a card says
 * of its rows is true of each of them, and no figure on it is the whole road's: held for every cut card, on the page.
 */
import { all, first, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { EXIT_REACH_M, nearExitReads } from "../src/features/motorway/near-exit.js";
import { renderMotorwayPage } from "../src/features/motorway/page.js";
import type { MotorwayReads } from "../src/features/motorway/page-parts.js";
import { junctionSlug, type Junction } from "../src/features/motorway/route.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { snapshotOf } from "./api-mock.js";

/** A road due north, an exit every tenth of a degree (11.1 km). */
const JUNCTIONS: readonly Junction[] = Array.from({ length: 10 }, (_, i) => ({ id: `j${String(i)}`, number: String(i), name: `Ort ${String(i)}`, kind: "junction", state: null, lat: 50 + i / 10, lon: 9, order: i }));
const EXIT = JUNCTIONS[4] as Junction;
const at = (lat: number, name = String(lat)) => ({ name, location: { lat, lon: 9 } });
const names = (rows: unknown): readonly unknown[] => (rows as readonly { readonly name?: unknown }[]).map((r) => r.name);
const META = { generatedAt: "2026-12-29T10:00:00Z", asOf: null, freshness: [], attribution: [], notes: { condition: [], purpose: [] }, notesByFamily: {} };
const read = (data: unknown): BlockRead => ({ data, meta: META, heldMs: 0, stale: false }) as unknown as BlockRead;
const NONE = { cond: null, list: null, timeline: null, crossings: null, weather: null, roadWeather: null, places: null } satisfies MotorwayReads;
const cutTowns = (rows: unknown, reachM = 25_000) => nearExitReads({ ...NONE, places: read(rows) }, EXIT, JUNCTIONS, reachM);
const near = (rows: unknown, reachM?: number): readonly unknown[] => names(cutTowns(rows, reachM).reads.places?.data);

describe("the rows near an exit", () => {
  it("are those within the reach, the nearest first; the edge counts", () => {
    expect(near([at(50), at(50.6), at(50.41), at(50.3)])).toEqual(["50.41", "50.3", "50.6"]);
    // 0.1 degrees of latitude: 11,119.5 m
    expect([near([at(50.5), at(50.41)], 11_120), near([at(50.5), at(50.41)], 11_119)]).toEqual([["50.41", "50.5"], ["50.41"]]);
  });
  it("are the nearest one alone where none is within the reach, and none where the road has none", () => {
    expect(near([at(52), at(51), at(53)])).toEqual(["51"]);
    expect([near([]), cutTowns(null).reads.places?.data]).toEqual([[], null]);
  });
  it("a row that says no place stays, after the others", () => {
    expect(near([{ name: "nowhere" }, at(50.4), "HE", at(52)])).toEqual(["50.4", "nowhere", undefined]);
  });
  it("a row between junctions lies at the nearer one; one the exit lies in is at the exit", () => {
    const way = (name: string, from: string, to: string | null) => ({ name, fromJunction: { id: from }, toJunction: to === null ? null : { id: to } });
    expect(near([way("5-9", "j5", "j9"), way("0-1", "j0", "j1"), way("8-2", "j8", "j2"), way("3", "j3", null)])).toEqual(["8-2", "5-9", "3"]);
    expect(near([{ name: "x", junctionFrom: { id: "j6" }, junctionTo: { id: "j7" } }, { name: "at", junction: { id: "j4" } }, { name: "town", exit: { id: "j5" } }, { name: "other road", junction: { id: "k1" } }])).toEqual(["at", "town", "x", "other road"]);
  });
  it("a stretch is asked for its two ends before its own point, which is its middle", () => {
    const stretch = (name: string, a: number, b: number) => ({ name, junctionFrom: { id: `j${String(a)}` }, junctionTo: { id: `j${String(b)}` }, location: { lat: 50 + (a + b) / 20, lon: 9 } });
    // through the exit with its middle 39 km away; beside it with its nearer end at 11 km; far away
    const blocks = [{ stretches: [stretch("through", 4, 9), stretch("beside", 5, 9), stretch("far", 8, 9)] }];
    const cut = nearExitReads({ ...NONE, along: read({ lorryNetwork: { blocks } }) }, EXIT, JUNCTIONS);
    expect(names((cut.reads.along?.data as { lorryNetwork: { blocks: { stretches: unknown }[] } }).lorryNetwork.blocks[0]?.stretches)).toEqual(["through", "beside"]);
    expect(cut.near["lorry"]).toEqual({ beyondM: null });
  });
  it("the lists of one card are judged together: a list with nothing near is empty beside one that has a row", () => {
    const cut = (osm: unknown) => nearExitReads({ ...NONE, speed: read({ official: [at(51)], osm }) }, EXIT, JUNCTIONS);
    expect(cut([at(50.4)]).reads.speed?.data).toEqual({ official: [], osm: [at(50.4)] });
    expect(cut([at(52)])).toMatchObject({ reads: { speed: { data: { official: [at(51)], osm: [] } } }, near: { speed: { beyondM: expect.closeTo(66_717, 0) as number } } });
  });
});

describe("the reads of an exit page", () => {
  const FAR = at(50.95);
  const NEAR = at(50.42);
  const reads: MotorwayReads = {
    ...NONE,
    cond: read({ situations: [FAR, NEAR] }),
    list: read([]),
    places: read([FAR, NEAR]),
    roadWeather: read({ runAt: "x", stale: true, stations: [FAR, NEAR] }),
    speed: read({ road: "A1", official: [FAR, NEAR], officialTotal: 5, osm: [NEAR], osmTotal: 1 }),
    along: read({
      messages: { items: [FAR, NEAR], detours: [FAR], policeSight: [{ land: "06" }], toldByLand: 7, truncated: true },
      detours: { outcome: "timeout" },
      lorryNetwork: { blocks: [{ publisher: "P", items: [{ ...FAR, kind: "height" }, { ...NEAR, kind: "hgv_ban" }, { ...NEAR, kind: "hgv_ban" }], restrictions: 90, kinds: [{ kind: "height", count: 90 }], prioritySegments: 4, priorityRoutes: 2, itemsLeftOut: 5, sectionsLeftOut: 6, unplaced: 3 }, { publisher: "Far", items: [FAR], restrictions: 1 }] },
      bridges: { items: [FAR], total: 9 },
    }),
  };
  const cut = nearExitReads(reads, EXIT, JUNCTIONS).reads;

  it("every list of a card is cut, and no figure of the whole road stands beside it", () => {
    expect(cut.places?.data).toEqual([NEAR]);
    expect(cut.roadWeather?.data).toEqual({ runAt: "x", stale: true, stations: [NEAR] });
    expect(cut.speed?.data).toEqual({ road: "A1", official: [NEAR], osm: [NEAR] });
    const kept = { ...NEAR, kind: "hgv_ban" };
    expect(cut.along?.data).toEqual({
      messages: { items: [NEAR], detours: [FAR], policeSight: [{ land: "06" }] },
      detours: { outcome: "timeout" },
      lorryNetwork: { blocks: [{ publisher: "P", items: [kept, kept], restrictions: 2, kinds: [{ kind: "hgv_ban", count: 2 }] }] },
      bridges: { items: [FAR], total: 9 },
    });
  });
  it("what is reported on the road and a read that failed are as they were", () => {
    expect(cut.cond).toBe(reads.cond);
    expect(nearExitReads({ ...reads, places: null, along: read(null) }, EXIT, JUNCTIONS).reads).toMatchObject({ places: null, along: { data: null } });
  });
  it("the reach is the setting's 25 km", () => {
    expect(EXIT_REACH_M).toBe(25_000);
  });
});

/** Each cut card with one list of it filled, as its answer holds it. */
const FILLED: Readonly<Record<string, (rows: readonly object[]) => Partial<MotorwayReads>>> = {
  cities: (rows) => ({ places: read(rows.map((r, i) => ({ ...r, id: String(i), class: "small", motorways: [] }))) }),
  messages: (rows) => ({ along: read({ messages: { items: rows.map((r) => ({ ...r, kind: "other", sourceFamily: "alpha" })), toldByLand: 4711, truncated: true } }) }),
  detours: (rows) => ({ along: read({ detours: { standing: rows.map((r) => ({ ...r, uNumber: "U 1" })), total: 4711 } }) }),
  lorry: (rows) => ({ along: read({ lorryNetwork: { blocks: [{ publisher: "P", items: rows.map((r) => ({ ...r, kind: "hgv_ban", junctionFrom: { id: "j4", name: "Ort 4" } })), restrictions: 4711, kinds: [{ kind: "height", count: 4711 }], prioritySegments: 4711, priorityRoutes: 4711, itemsLeftOut: 4711, sectionsLeftOut: 4711, unplaced: 4711 }] } }) }),
  roadweather: (rows) => ({ roadWeather: read({ stations: rows.map((r) => ({ ...r, junction: null, hours: [{ validAt: "2026-12-29T11:00:00Z", roadCondition: null, surfaceTempC: 1, airTempC: null }] })), total: 4711 }) }),
  speed: (rows) => ({ speed: read({ official: rows.map((r) => ({ ...r, sourceFamily: "alpha" })), officialTotal: 4711, osm: [] }) }),
};
const FAILED: Readonly<Record<string, Partial<MotorwayReads>>> = {
  cities: { places: null },
  messages: { along: read({ messages: { outcome: "timeout", items: [], toldByLand: 4711 } }) },
  detours: { along: read({ detours: { outcome: "unavailable" } }) },
  lorry: { along: read({ lorryNetwork: { outcome: "timeout" } }) },
  roadweather: { roadWeather: null },
  speed: { speed: null },
};
const RECORDED = snapshotOf<{ readonly data: Record<string, unknown>; readonly meta: { readonly generatedAt: string } }>("getMotorwayConditions");
const COND = { meta: { ...RECORDED?.meta, notesByFamily: {} }, data: { ...RECORDED?.data, situations: [] }, heldMs: 0, stale: false } as unknown as BlockRead;
const NOW = new Date(RECORDED?.meta.generatedAt ?? Number.NaN);
/** The card of a kind on the exit's page, whole; null where the page has none. */
function cardOf(lang: Lang, kind: string, more: Partial<MotorwayReads>) {
  const list = read([{ road: "A1", name: "A1", exits: JUNCTIONS }]);
  const page = renderMotorwayPage(lang, "A1", { ...NONE, cond: COND, list, ...more }, junctionSlug(EXIT), NOW);
  if (page.kind !== "page") throw new Error(page.kind);
  return first(page.html, `#mwk-${kind}`);
}
/** What the card says of where its rows lie. */
function saidOf(lang: Lang, kind: string, more: Partial<MotorwayReads>): string | null {
  const card = cardOf(lang, kind, more);
  const c = BLOCKS_COPY[lang];
  const starts = [c.place.ring, c.mw.page.nearestAt].map((x) => x.split("{d}")[0] ?? "").filter((x) => x !== "");
  return card === null ? null : (all(card, "p.motorway__note").map(text).find((x) => starts.some((s) => x.startsWith(s))) ?? null);
}

describe.each(Object.keys(FILLED))("the card %s on an exit's page", (kind) => {
  const filled = FILLED[kind]!;
  it("says the reach when each of its rows is within it", () => {
    expect(saidOf("de", kind, filled([at(50.42), at(50.95)]))).toBe("im Umkreis von 25 km");
  });
  it("says how far the nearest row is when none is within the reach", () => {
    expect(saidOf("de", kind, filled([at(51.4), at(52)]))).toBe("der nächste Eintrag mit Ortsangabe: 111 km entfernt");
  });
  it("says nothing of the reach over a row that says no place", () => {
    const rows = [at(50.42), { name: "nowhere" }];
    if (kind === "lorry") rows.splice(1, 1, { name: "nowhere", junctionFrom: { id: "elsewhere" } } as never);
    const more = kind === "lorry" ? { along: read({ lorryNetwork: { blocks: [{ publisher: "P", items: rows }] } }) } : filled(rows);
    expect([cardOf("de", kind, more) === null, saidOf("de", kind, more)]).toEqual([false, null]);
  });
  it("says nothing over no row, nor over a read that failed", () => {
    expect([saidOf("de", kind, filled([])), saidOf("de", kind, FAILED[kind]!)]).toEqual([null, null]);
  });
  it("shows no figure of the whole road", () => {
    expect(text(cardOf("de", kind, filled([at(50.42), at(50.95)]))!)).not.toMatch(/4[.\s]?711/u);
  });
});

it("both sentences are written in every language, with the distance", () => {
  for (const l of LIVE_LANGS) for (const s of [BLOCKS_COPY[l].place.ring, BLOCKS_COPY[l].mw.page.nearestAt]) expect(fill(s, { d: "7 km" }), l).toContain("7 km");
  expect(new Set(LIVE_LANGS.map((l) => BLOCKS_COPY[l].mw.page.nearestAt)).size).toBe(LIVE_LANGS.length);
});
