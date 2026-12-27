/** The motorways around a place: which place a key names, which rows stand, and the status when nothing can be said. */
import { describe, expect, it } from "vitest";
import type { ApiCache } from "../src/api/cache.js";
import { motorwayNearFromApi, nearRowsOf, renderMotorwayNearFromApi } from "../src/blocks/motorway-near.js";
import { answer, each, links, words } from "./fixtures/motorway-decisions.js";

type Reply = { readonly data: unknown } | "stale" | "error" | "not-found";
const ROWS = [{ road: "A1", distanceM: 900, lamp: "red" }];
const PLACE: Readonly<Record<string, Reply>> = {
  "/v1/location": { data: { mayLieOutsideGermany: false, gemeinde: { name: "Köln" } } },
  "/v1/places/{placeId}/overview": { data: { place: { name: "Köln" }, gemeinde: { code: "05315000" } } },
  "/v1/places/by-ags/{ags}": { data: { name: "Köln" } },
  "/v1/motorways": { data: ROWS },
};
/** An API that gives these answers, and what it was asked; `old`: every answer is a kept copy. */
function told(o: Readonly<Record<string, Reply>> = {}, old = false) {
  const asked: { readonly path: string; readonly params: unknown; readonly opts: unknown }[] = [];
  const get = (path: string, params: unknown, opts: unknown): Promise<unknown> => {
    asked.push({ path, params, opts });
    const r = o[path] ?? PLACE[path];
    return Promise.resolve(typeof r === "object" ? { state: old ? "stale" : "fresh", ageMs: 0, envelope: { data: r.data, meta: answer(null).meta } } : { state: r });
  };
  return { cache: { get } as unknown as ApiCache, asked };
}
const near = (key: string, o?: Readonly<Record<string, Reply>>, old?: boolean) => motorwayNearFromApi(told(o, old).cache, "de", key, 25);

const PT = "pt:50.9412,6.9581";
const [LOCATION, OVERVIEW, BY_AGS, ROADS] = Object.keys(PLACE) as [string, string, string, string];

describe("the place a key names", () => {
  it.each([
    [PT, LOCATION, { at: "50.94,6.96" }, "50.94,6.96"],
    ["slug:koeln", OVERVIEW, { placeId: "koeln" }, "ags:05315000"],
    ["ags:05315000", BY_AGS, { ags: "05315000" }, "ags:05315000"],
  ])("%s: its name, then the motorways around it, each read the visitor's own", async (key, path, params, at) => {
    const t = told();
    const r = await motorwayNearFromApi(t.cache, "de", key, 25, { timeoutMs: 900 });
    expect(r?.status).toBe(200);
    expect(words((r as { html: string }).html)).toMatch(/^Autobahnen im Umkreis von 25 km um Köln/u);
    expect(t.asked.map((x) => [x.path, x.params])).toEqual([[path, params], [ROADS, { at, radius_m: 25_000 }]]);
    for (const x of t.asked) expect(x.opts).toMatchObject({ visitor: true, timeoutMs: 900 });
  });

  it.each<[string, string, Readonly<Record<string, Reply>>, number]>([
    ["a position that may lie abroad", PT, { [LOCATION]: { data: { mayLieOutsideGermany: true, gemeinde: { name: "Köln" } } } }, 404],
    ["a position in no place", PT, { [LOCATION]: { data: { gemeinde: null } } }, 404],
    ["a place without a name", PT, { [LOCATION]: { data: { gemeinde: { name: "" } } } }, 404],
    ["an answer of another shape", PT, { [LOCATION]: { data: null } }, 404],
    ["no answer for a position", PT, { [LOCATION]: "error" }, 502],
    ["a page of no place", "slug:nirgends", { [OVERVIEW]: "not-found" }, 404],
    ["no answer for a page", "slug:koeln", { [OVERVIEW]: "error" }, 502],
    ["a page without a name", "slug:koeln", { [OVERVIEW]: { data: { place: null, gemeinde: { code: "05315000" } } } }, 404],
    ["a page without its key", "slug:koeln", { [OVERVIEW]: { data: { place: { name: "Köln" }, gemeinde: null } } }, 404],
    ["a page with a key that is none", "slug:koeln", { [OVERVIEW]: { data: { place: { name: "Köln" }, gemeinde: { code: "5315" } } } }, 404],
    ["a page answer of another shape", "slug:koeln", { [OVERVIEW]: { data: null } }, 404],
    ["a key of no place", "ags:99999999", { [BY_AGS]: "not-found" }, 404],
    ["no answer for a key", "ags:05315000", { [BY_AGS]: "error" }, 502],
    ["a key without a name", "ags:05315000", { [BY_AGS]: { data: {} } }, 404],
    ["a key's answer of another shape", "ags:05315000", { [BY_AGS]: { data: null } }, 404],
    ["no answer for the motorways", PT, { [ROADS]: "error" }, 502],
    ["motorways of another shape", PT, { [ROADS]: { data: {} } }, 502],
  ])("%s", async (_, key, o, status) => expect(await near(key, o)).toEqual({ status }));

  it("a kept copy serves as well as a fresh answer", async () => {
    for (const key of [PT, "slug:koeln", "ags:05315000"]) expect((await near(key, {}, true))?.status).toBe(200);
  });
  it("nothing is asked for a slug that is none or a key of no known kind", async () => {
    const t = told();
    expect(await motorwayNearFromApi(t.cache, "de", "slug:Kein Ort", 25)).toEqual({ status: 404 });
    for (const key of ["plz:50667", "ags:531", "koeln"]) expect(await motorwayNearFromApi(t.cache, "de", key, 25)).toBeUndefined();
    expect(t.asked).toEqual([]);
  });
});

describe("the block", () => {
  it("a row for each motorway, in the answer's order: a lamp only where it states one, a link only to a page the site has", () => {
    const rows = nearRowsOf([...ROWS, { road: "A9999", distanceM: 12_000, lamp: "blue" }, { road: "A2", distanceM: 0, lamp: "amber" }, { road: "A3", distanceM: 1, lamp: "green" }])!;
    expect(rows.map((r) => r.lamp)).toEqual(["red", null, "amber", "green"]);
    const html = renderMotorwayNearFromApi("de", { place: "Köln", radiusKm: 25, rows });
    expect(each(html, "li")).toEqual(["A1 Ampel dort: Rot 900 m", "A9999 12 km", "A2 Ampel dort: Gelb 50 m", "A3 Ampel dort: Grün 50 m"]);
    expect(links(html)).toEqual(["A1 -> /de/autobahn/a1", "A2 -> /de/autobahn/a2", "A3 -> /de/autobahn/a3"]);
  });
  it("says that there is none", () => {
    expect(words(renderMotorwayNearFromApi("de", { place: "Köln", radiusKm: 25, rows: [] }))).toBe("Keine Autobahn im Umkreis von 25 km um Köln.");
  });
  it("one row of another shape refuses the whole answer", () => {
    for (const x of [null, { road: 5, distanceM: 1 }, { road: "A1" }, { road: "A1", distanceM: Number.NaN }]) expect(nearRowsOf([...ROWS, x])).toBeNull();
    expect([nearRowsOf({}), nearRowsOf([])]).toEqual([null, []]);
  });
});
