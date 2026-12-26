/**
 * viafrei-web#90, the parity criterion: the Köln, Berlin, München and A3 searches on the API give today's groups with
 * today's counts. "Today" is the issue's table, read off the production search on 2026-12-03:
 *
 *   /de/search?q=Köln     Bahnhöfe 63, Anschlussstellen 29, Neuigkeiten 2
 *   /en/search?q=Berlin   Places 3, Areas and addresses 5, Stations 306, Junctions 4, News 2
 *   /en/search?q=München  Places 2, Areas 5, Stations 56, Junctions 38
 *
 * Each world below is the API as it would answer the query, SYNTHETIC rows in the recorded answers' frames, sized so a
 * search that reads everything finds today's counts: more stations than one 1 000-record page in the catalogue, the
 * districts beyond the five listed, and the 25 same-named points of interest the 0.3.3 search showed as a group of its
 * own. A search that cuts a catalogue, misses the districts or lists the points of interest fails here. The counts of
 * the real data are the production-like run's (the issue's third criterion); this proves the code reads and groups them.
 *
 * FIXTURE: SYNTHETIC catalogue, junction, place and point-of-interest rows in the recorded answers' frames.
 */
import { afterEach, describe, expect, it } from "vitest";
import { searchApi } from "../src/features/search/api-search.js";
import type { SearchAsk } from "../src/features/search/kinds.js";
import { SEARCH_RESULTS_DEADLINE_MS } from "../src/features/search/limits.js";
import { createSearchApiCache } from "../src/features/search/store.js";
import type { Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Body = { data: unknown; meta: { generatedAt: string; attribution: { family: string }[] } & Record<string, unknown> };
const snap = (id: string): Body => {
  const s = snapshotOf<Body>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date(snap("listMotorways").meta.generatedAt);
const PAGE: SearchAsk = { mode: "page", kind: null, page: 1 };

type World = {
  /** Stations named after the town (each its own page), beside 3 000 others the query does not name. */
  readonly stations: number;
  /** Junctions named after the town on the first recorded motorway. */
  readonly junctions: number;
  readonly towns: readonly string[];
  /** City districts the API answers, more than the five listed. */
  readonly districts: readonly string[];
};

const slugOf = (s: string): string => s.toLowerCase().replace(/ü/gu, "ue").replace(/ö/gu, "oe").replace(/[^a-z0-9]+/gu, "-");
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

const respondOf = (town: string, w: World): Readonly<Record<string, (url: URL) => MockReply>> => {
  const stations = [
    ...range(w.stations).map((i) => ({ slug: `${slugOf(town)}-halt-${String(i)}`, lastModified: null, name: `${town} Halt ${String(i)}`, town, category: 5, sourceFamily: "delfi_static" })),
    ...range(3000).map((i) => ({ slug: `ort-${String(i)}`, lastModified: null, name: `Ort ${String(i)}`, town: `Ort ${String(i)}`, category: 6, sourceFamily: "delfi_static" })),
  ];
  const catalogue = (url: URL): MockReply => {
    const kind = url.pathname.split("/").pop() ?? "";
    const s = snap("listStations");
    const items = kind === "stations" ? stations : [];
    return ok({ data: { kind, total: items.length, items }, meta: { ...s.meta, attribution: kind === "stations" ? s.meta.attribution : [], page: { limit: 50000, hasMore: false, nextCursor: null } } });
  };
  const motorways = (url: URL): MockReply => {
    const s = snap("listMotorways");
    if (url.searchParams.get("with_exits") !== "true") return ok(s);
    const exits = range(w.junctions).map((i) => ({ id: `x${String(i)}`, number: String(i + 1), name: `${town}-Teil ${String(i)}`, kind: "junction", state: "05", lat: 50 + i / 100, lon: 7 }));
    s.data = (s.data as Record<string, unknown>[]).map((r, i) => ({ ...r, exits: i === 0 ? exits : [] }));
    return ok(s);
  };
  const towns = w.towns.map((name, i) => ({ id: `0500000${String(i)}`, name, kind: "municipality", ags: `0500000${String(i)}`, slug: slugOf(name), location: { lat: 50, lon: 7 }, sourceFamily: "bkg_gvisys", population: 1000 - i }));
  const districts = w.districts.map((name, i) => ({ id: `g${String(i)}`, name, kind: "locality", partOf: `Gemeinde ${String(i)}`, geonameId: 9400000 + i, location: { lat: 50, lon: 7 }, sourceFamily: "geonames" }));
  // the 0.3.3 search's group of 25: points of interest all bearing the town's name
  const pois = range(25).map((i) => ({ id: i + 1, name: i === 0 ? town : `${town} Imbiss ${String(i)}`, category: "amenity", kind: "restaurant", place: town, location: { lat: 50, lon: 7 }, sourceFamily: "osm" }));
  const limitOf = (u: URL): number => Number(u.searchParams.get("limit") ?? "5");
  return {
    listCatalogue: catalogue,
    listMotorways: motorways,
    listPlaces: (u) => ok({ data: (u.searchParams.get("kind") === "locality" ? districts : towns).slice(0, limitOf(u)), meta: snap("listPlaces").meta }),
    listPois: (u) => ok({ data: pois.slice(0, limitOf(u)), meta: snap("listPois").meta }),
  };
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const groupsOf = async (lang: Lang, q: string, respond: Readonly<Record<string, (url: URL) => MockReply>>) => {
  const m = createApiMock({ fields: ["PlaceItem.slug", "Poi.id"], respond });
  mocks.push(m);
  const cache = createSearchApiCache(API_BASE, { fetchImpl: m.fetch, env: {}, now: () => NOW.getTime() });
  const a = await searchApi(lang, q, PAGE, { cache, deadlineMs: SEARCH_RESULTS_DEADLINE_MS });
  return { partial: a?.partial ?? null, groups: Object.fromEntries((a?.groups ?? []).map((g) => [g.kind, g.total])) };
};

describe("viafrei-web#90: today's groups and counts for the issue's searches", () => {
  // A difference from today's row, stated rather than hidden: today's search showed Köln with no Orte and no Gebiete;
  // on the API the town itself and the district that begins with its name are listed (place 1, area 1). News is the
  // site's own group, not an API kind, so it is not in the map.
  it("Köln: Bahnhöfe 63 and Anschlussstellen 29 as today, plus the town and its district; no group of points of interest", async () => {
    const w: World = { stations: 63, junctions: 29, towns: ["Köln"], districts: ["Kölnische Höfe"] };
    const { groups, partial } = await groupsOf("de", "Köln", respondOf("Köln", w));
    expect(partial).toEqual([]);
    expect(groups).toEqual({ place: 1, area: 1, station: 63, exit: 29 });
  });

  it("Berlin: Places 3, Areas 5, Stations 306, Junctions 4 as today; no group of points of interest", async () => {
    const w: World = { stations: 306, junctions: 4, towns: ["Berlin", "Berlingerode", "Berlingen"], districts: ["Berlin", "Berliner Chaussee", "Berliner Vorstadt", "Berlinghausen", "Berlinchen", "Berlinerhof"] };
    const { groups, partial } = await groupsOf("en", "Berlin", respondOf("Berlin", w));
    expect(partial).toEqual([]);
    expect(groups).toEqual({ place: 3, area: 5, station: 306, exit: 4 });
  });

  it("München: Places 2, Areas 5, Stations 56, Junctions 38 as today; no group of points of interest", async () => {
    const w: World = { stations: 56, junctions: 38, towns: ["München", "Münchenbernsdorf"], districts: ["München", "Münchenreuth", "Münchenroda", "Münchendorf", "Münchenhof", "Münchenau"] };
    const { groups, partial } = await groupsOf("en", "München", respondOf("München", w));
    expect(partial).toEqual([]);
    expect(groups).toEqual({ place: 2, area: 5, station: 56, exit: 38 });
  });

  it("A3: the motorway; no district asked, no place, area or station; a point of interest only by its exact name", async () => {
    const w: World = { stations: 0, junctions: 0, towns: [], districts: ["A3 Siedlung"] };
    const { groups, partial } = await groupsOf("de", "A3", respondOf("A3", w));
    expect(partial).toEqual([]);
    expect(groups).toHaveProperty("motorway");
    for (const k of ["place", "area", "station"]) expect(groups).not.toHaveProperty(k);
    // of the 25 the API answers, the one named "A3" (as the digest's exact read), never "A3 Imbiss …"
    expect(groups["poi"]).toBe(1);
  });
});
