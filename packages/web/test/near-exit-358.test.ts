/**
 * An exit page's part of the motorway's lists (viafrei-web#358; `features/motorway/near-exit.ts`): the rows within the
 * reach, the nearest first, and those that say no place; a card with neither is left out. What a card says of its rows is
 * true of each of them, no figure on it reads as the exit's that is the whole road's, and a list cut short says so: held
 * for every cut card, on the page.
 */
import { all, first, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { EXIT_REACH_M, nearExitReads } from "../src/features/motorway/near-exit.js";
import { renderMotorwayPage } from "../src/features/motorway/page.js";
import type { MotorwayReads } from "../src/features/motorway/page-parts.js";
import { junctionSlug, type Junction } from "../src/features/motorway/route.js";
import type { Lang } from "../src/site/pages.js";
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
  it("are none where none is within the reach: the nearest one given need not be the nearest one", () => {
    expect([near([at(52), at(51), at(53)]), near([])]).toEqual([[], []]);
    expect([cutTowns([at(51)]).near, cutTowns([]).near, cutTowns(null).near]).toEqual([{ cities: "none" }, { cities: "none" }, {}]);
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
    expect(cut.near["lorry"]).toBe("within");
  });
  it("a card holds rows when one of its lists does", () => {
    const cut = (osm: unknown) => nearExitReads({ ...NONE, speed: read({ official: [at(51)], osm }) }, EXIT, JUNCTIONS);
    expect(cut([at(50.4)])).toMatchObject({ reads: { speed: { data: { official: [], osm: [at(50.4)] } } }, near: { speed: "within" } });
    expect(cut([at(52)]).near).toEqual({ speed: "none" });
  });
});

it("a card whose one list came without a row near the exit, while its other did not come, is not left out as empty", () => {
  const far = read({ messages: { items: [], detours: [at(52)] } });
  expect(nearExitReads({ ...NONE, messages: far, along: null }, EXIT, JUNCTIONS).near["detours"]).toBeUndefined();
  expect(nearExitReads({ ...NONE, messages: far, along: read({ detours: { outcome: "timeout" } }) }, EXIT, JUNCTIONS).near["detours"]).toBeUndefined();
  expect(nearExitReads({ ...NONE, messages: far, along: read({ detours: { standing: [] } }) }, EXIT, JUNCTIONS).near["detours"]).toBe("none");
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
    messages: read({ messages: { items: [FAR, NEAR], detours: [FAR], policeSight: [{ land: "06" }], toldByLand: 7, truncated: true } }),
    along: read({
      detours: { outcome: "timeout" },
      lorryNetwork: { blocks: [{ publisher: "P", items: [{ ...FAR, kind: "height" }, { ...NEAR, kind: "hgv_ban" }, { ...NEAR, kind: "hgv_ban" }], restrictions: 90, kinds: [{ kind: "height", count: 90 }], prioritySegments: 4, priorityRoutes: 2, itemsLeftOut: 5, sectionsLeftOut: 6, unplaced: 3 }, { publisher: "Far", items: [FAR], restrictions: 1 }] },
      bridges: { items: [FAR], total: 9 },
    }),
  };
  const cut = nearExitReads(reads, EXIT, JUNCTIONS).reads;

  it("every list of a card is cut, no figure of the whole road stands beside it, and what says that a list is not whole stays", () => {
    expect(cut.places?.data).toEqual([NEAR]);
    expect(cut.roadWeather?.data).toEqual({ runAt: "x", stale: true, stations: [NEAR] });
    expect(cut.speed?.data).toEqual({ road: "A1", official: [NEAR], officialTotal: 5, officialGiven: 2, osm: [NEAR], osmTotal: 1, osmGiven: 1 });
    const kept = { ...NEAR, kind: "hgv_ban" };
    expect(cut.messages?.data).toEqual({ messages: { items: [NEAR], detours: [], policeSight: [{ land: "06" }], truncated: true } });
    expect(cut.along?.data).toEqual({
      detours: { outcome: "timeout" },
      lorryNetwork: { blocks: [{ publisher: "P", items: [kept, kept], restrictions: 2, kinds: [{ kind: "hgv_ban", count: 2 }], itemsLeftOut: 5, sectionsLeftOut: 6 }] },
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
  messages: (rows) => ({ messages: read({ messages: { items: rows.map((r) => ({ ...r, kind: "other", sourceFamily: "alpha" })), toldByLand: 4711 } }) }),
  detours: (rows) => ({ along: read({ detours: { standing: rows.map((r) => ({ ...r, uNumber: "U 1" })), total: 4711 } }) }),
  lorry: (rows) => ({ along: read({ lorryNetwork: { blocks: [{ publisher: "P", items: rows.map((r) => ({ ...r, kind: "hgv_ban", junctionFrom: { id: "j4", name: "Ort 4" } })), restrictions: 4711, kinds: [{ kind: "height", count: 4711 }], prioritySegments: 4711, priorityRoutes: 4711, unplaced: 4711 }] } }) }),
  roadweather: (rows) => ({ roadWeather: read({ stations: rows.map((r) => ({ ...r, junction: null, hours: [{ validAt: "2026-12-29T11:00:00Z", roadCondition: null, surfaceTempC: 1, airTempC: null }] })), total: 4711 }) }),
  speed: (rows) => ({ speed: read({ official: rows.map((r) => ({ ...r, sourceFamily: "alpha" })), osm: [] }) }),
};
const FAILED: Readonly<Record<string, Partial<MotorwayReads>>> = {
  cities: { places: null },
  messages: { messages: read({ messages: { outcome: "timeout", items: [], toldByLand: 4711 } }) },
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
  return card === null ? null : (all(card, "p.motorway__note").map(text).find((x) => x === fill(c.place.ring, { d: "25 km" })) ?? null);
}

describe.each(Object.keys(FILLED))("the card %s on an exit's page", (kind) => {
  const filled = FILLED[kind]!;
  it("says the reach when each of its rows is within it", () => {
    expect(saidOf("de", kind, filled([at(50.42), at(50.95)]))).toBe("im Umkreis von 25 km");
  });
  it("is left out where no row is within the reach, and where the road has none", () => {
    expect([cardOf("de", kind, filled([at(51.4), at(52)])), cardOf("de", kind, filled([]))]).toEqual([null, null]);
  });
  it("says nothing of the reach over a row that says no place", () => {
    const rows = [at(50.42), { name: "nowhere" }];
    if (kind === "lorry") rows.splice(1, 1, { name: "nowhere", junctionFrom: { id: "elsewhere" } } as never);
    const more = kind === "lorry" ? { along: read({ lorryNetwork: { blocks: [{ publisher: "P", items: rows }] } }) } : filled(rows);
    expect([cardOf("de", kind, more) === null, saidOf("de", kind, more)]).toEqual([false, null]);
  });
  it("says of a read that failed what it says on the motorway's page, and nothing of the reach", () => {
    const says = cardOf("de", kind, FAILED[kind]!);
    expect([says !== null && all(says, "p.motorway__error").length, saidOf("de", kind, FAILED[kind]!)]).toEqual([1, null]);
  });
  it("shows no figure of the whole road", () => {
    expect(text(cardOf("de", kind, filled([at(50.42), at(50.95)]))!)).not.toMatch(/4[.\s]?711/u);
  });
});

/** The answers that hold a part of the road's rows and say so, each with the words its card says it in. */
const CUT_SHORT: Readonly<Record<string, { readonly more: Partial<MotorwayReads>; readonly says: string }>> = {
  messages: { more: { messages: read({ messages: { items: [{ ...at(50.42), kind: "other" }, { ...at(52), kind: "other" }], truncated: true } }) }, says: "die Liste ist unvollständig" },
  lorry: { more: { along: read({ lorryNetwork: { blocks: [{ publisher: "P", items: [{ ...at(50.42), kind: "hgv_ban" }] }, { publisher: "Q", items: [{ ...at(52), kind: "hgv_ban" }], itemsLeftOut: 12 }] } }) }, says: "Q: Die Liste zeigt die ersten Einträge entlang der Autobahn; nicht aufgeführt: weitere Beschränkungen: 12." },
  speed: { more: { speed: read({ official: [at(50.42), at(52), at(53)], officialTotal: 10, osm: [] }) }, says: "Die Quelle liefert 3 Standorte auf einmal; 7 weitere an dieser Autobahn sind nicht aufgeführt." },
};
it.each(Object.keys(CUT_SHORT))("the card %s says on an exit's page that its source's list is not whole", (kind) => {
  const { more, says } = CUT_SHORT[kind]!;
  expect([text(cardOf("de", kind, more)!).includes(says), saidOf("de", kind, more)]).toEqual([true, "im Umkreis von 25 km"]);
});
