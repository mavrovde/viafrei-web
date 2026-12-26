/**
 * viafrei-web#90: the site search on the API as today's search answers it. Found switching the search group on in
 * production (2026-12-03): the station and road catalogues were read as ONE page of the API's default 1 000 records
 * (the station catalogue holds about 8 500, so most stations were never found), and places, areas and points of
 * interest were three separate reads (no districts for a name, a group of 25 same-named points of interest).
 *
 * Proven here: every catalogue page is read (an API that pages at 1 000 answers a station on its third page), a page
 * that fails or pages that miss the stated total leave the kind missing (never a cut list); and the place list is the
 * digest's ONE ranked list of eight — a town's name lists the town and its districts, a point of interest only where
 * there is room, never one bearing the town's very name. Each test fails on the 0.3.3 code.
 *
 * FIXTURE: SYNTHETIC catalogue, place and point-of-interest rows in the recorded answers' frames (meta, attribution).
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { searchApi } from "../src/features/search/api-search.js";
import type { SearchAsk } from "../src/features/search/kinds.js";
import { SEARCH_RESULTS_DEADLINE_MS } from "../src/features/search/limits.js";
import { createSearchApiCache } from "../src/features/search/store.js";
import { resolveSearchPage } from "../src/features/search/page.js";
import type { Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Body = { data: unknown; meta: { generatedAt: string; attribution: { family: string }[]; page?: unknown } & Record<string, unknown> };
const snap = (id: string): Body => {
  const s = snapshotOf<Body>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date(snap("listMotorways").meta.generatedAt);
const PAGE: SearchAsk = { mode: "page", kind: null, page: 1 };

/** The API paging at 1 000: 2 551 SYNTHETIC stations by slug, "Zielstadt Hbf" the last, on the third page. */
const STATIONS = [
  ...Array.from({ length: 2550 }, (_, i) => ({ slug: `ort-${String(i).padStart(4, "0")}`, lastModified: null, name: `Ort ${String(i)}`, town: `Ort ${String(i)}`, category: 6, sourceFamily: "delfi_static" })),
  { slug: "zielstadt-hbf", lastModified: null, name: "Zielstadt Hbf", town: "Zielstadt", category: 2, sourceFamily: "delfi_static" },
];
const API_PAGE = 1000;
type Paging = { readonly total?: number; readonly fail?: number };
const pagedCatalogue = (p: Paging = {}) => (url: URL): MockReply => {
  const kind = url.pathname.split("/").pop() ?? "";
  const meta = { ...snap("listStations").meta };
  if (kind !== "stations") return ok({ data: { kind, total: 0, items: [] }, meta: { ...meta, attribution: [], page: { limit: API_PAGE, hasMore: false, nextCursor: null } } });
  const from = Number(url.searchParams.get("cursor") ?? "0");
  if (p.fail !== undefined && from === p.fail) return problem(503, "upstream-unavailable");
  const items = STATIONS.slice(from, from + API_PAGE);
  const more = from + API_PAGE < STATIONS.length;
  return ok({ data: { kind, total: p.total ?? STATIONS.length, items }, meta: { ...meta, page: { limit: API_PAGE, hasMore: more, nextCursor: more ? String(from + API_PAGE) : null } } });
};

const placesMeta = () => snap("listPlaces").meta;
const town = (name: string, ags: string, slug: string) => ({ id: ags, name, kind: "municipality", ags, slug, kreis: null, location: { lat: 52.5, lon: 13.4 }, sourceFamily: "bkg_gvisys", population: 1000 });
/** A city district with the proposed `PlaceItem.geonameId` (null: the answer without it). */
const locality = (geonameId: number | null, name: string, partOf: string) => ({ id: `g${String(geonameId)}`, name, kind: "locality", partOf, location: { lat: 52.5, lon: 13.4 }, sourceFamily: "geonames", ...(geonameId === null ? {} : { geonameId }) });
const poi = (id: number, name: string, place: string) => ({ id, name, category: "amenity", kind: "restaurant", place, location: { lat: 52.5, lon: 13.4 }, sourceFamily: "osm" });
const limitOf = (u: URL): number => Number(u.searchParams.get("limit") ?? "1000");
/** listPlaces by kind and listPois, each honouring its `limit` as the API does: SYNTHETIC rows in the recorded frames. */
const placeApi = (towns: unknown[], localities: unknown[], pois: unknown[] | null) => ({
  listPlaces: (u: URL) => ok({ data: (u.searchParams.get("kind") === "locality" ? localities : towns).slice(0, limitOf(u)), meta: placesMeta() }),
  listPois: (u: URL) => (pois === null ? problem(503, "upstream-unavailable") : ok({ data: pois.slice(0, limitOf(u)), meta: snap("listPois").meta })),
});

type Respond = Readonly<Record<string, (url: URL) => MockReply>>;
let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const apiOf = (r: Respond) => {
  const m = createApiMock({
    fields: ["PlaceItem.slug", "Poi.id"],
    respond: { listCatalogue: pagedCatalogue(), listMotorways: () => ok({ ...snap("listMotorways"), data: (snap("listMotorways").data as Record<string, unknown>[]).map((x) => ({ ...x, exits: [] })) }), ...r },
  });
  mocks.push(m);
  return { m, cache: createSearchApiCache(API_BASE, { fetchImpl: m.fetch, env: {}, now: () => NOW.getTime() }) };
};
const search = async (q: string, r: Respond = {}) => {
  const { m, cache } = apiOf(r);
  return { m, a: await searchApi("de", q, PAGE, { cache, deadlineMs: SEARCH_RESULTS_DEADLINE_MS }) };
};
const page = async (lang: Lang, q: string, r: Respond = {}) => {
  const { cache } = apiOf(r);
  return (await resolveSearchPage(lang, new URLSearchParams({ q }), { cache })).html;
};
const names = (html: string, kind: string) => all(first(html, `.ss-group--${kind}`) ?? "", ".place-opt__name").map(text);
const hrefs = (html: string, kind: string) => all(first(html, `.ss-group--${kind}`) ?? "", "a.place-opt").map((a) => a.attrs["href"]);
const kinds = (a: Awaited<ReturnType<typeof search>>["a"]) => a?.groups.map((g) => g.kind) ?? [];
const totalOf = (a: Awaited<ReturnType<typeof search>>["a"], k: string) => a?.groups.find((g) => g.kind === k)?.total ?? 0;

describe("viafrei-web#90: every catalogue page", () => {
  it("finds a station on the third page of an API that pages at 1 000, asking each page once at the contract's largest", async () => {
    const { m, a } = await search("Zielstadt");
    expect(kinds(a)).toContain("station");
    const asked = m.calls.filter((c) => c.url.pathname === "/v1/catalogue/stations").map((c) => c.url.searchParams.toString());
    expect(asked).toEqual(["limit=50000&lang=de", "limit=50000&cursor=1000&lang=de", "limit=50000&cursor=2000&lang=de"]);
    const html = await page("de", "Zielstadt");
    expect(names(html, "station")).toEqual(["Zielstadt Hbf"]);
  });

  it("a page that fails leaves the stations missing, never a cut list", async () => {
    const { a } = await search("Zielstadt", { listCatalogue: pagedCatalogue({ fail: 1000 }) });
    expect(kinds(a)).not.toContain("station");
    expect(a?.partial).toContain("station");
  });

  it("pages that do not add up to the stated total leave the stations missing", async () => {
    const { a } = await search("Ort 1", { listCatalogue: pagedCatalogue({ total: STATIONS.length + 1 }) });
    expect(kinds(a)).not.toContain("station");
    expect(a?.partial).toContain("station");
  });
});

describe("viafrei-web#90: the digest's one place list", () => {
  // the rows of today's /en/search?q=Berlin (2026-12-03): Places 3, Areas and addresses 5, no point of interest; the
  // district keys of its first two links, the rest SYNTHETIC; a sixth district and 25 points of interest the API would
  // offer beyond the digest's sizes
  const berlin = placeApi(
    [town("Berlin", "11000000", "berlin"), town("Berlingerode", "16061012", "berlingerode"), town("Berlingen", "07233008", "berlingen")],
    [
      locality(2950158, "Berlin", "Seedorf"),
      locality(11611368, "Berliner Chaussee", "Magdeburg"),
      locality(9000003, "Berliner Vorstadt", "Potsdam"),
      locality(9000004, "Berlinghausen", "Meinerzhagen"),
      locality(9000005, "Berlinchen", "Wittstock/Dosse"),
      locality(9000006, "Berlinerhof", "Hennef"),
    ],
    [poi(1, "Berlin", "Berlin"), ...Array.from({ length: 24 }, (_, i) => poi(i + 2, `Berlin Imbiss ${String(i)}`, "Berlin"))],
  );

  it("a town's name gives today's groups: the towns and five districts within eight, no point of interest", async () => {
    const { a } = await search("Berlin", berlin);
    expect(kinds(a).filter((k) => k === "place" || k === "area" || k === "poi")).toEqual(["place", "area"]);
    expect(totalOf(a, "place")).toBe(3);
    expect(totalOf(a, "area")).toBe(5);
    expect(a?.partial).toEqual([]);
    const html = await page("en", "Berlin", berlin);
    expect(names(html, "place")).toEqual(["Berlin", "Berlingerode", "Berlingen"]);
    expect(hrefs(html, "place")[0]).toBe("/en/place/berlin");
    expect(names(html, "area")).toEqual(["Berlin, Seedorf", "Berliner Chaussee, Magdeburg", "Berliner Vorstadt, Potsdam", "Berlinghausen, Meinerzhagen", "Berlinchen, Wittstock/Dosse"]);
    // the digest's pick key: the home's cards titled with the district
    expect(hrefs(html, "area").slice(0, 2)).toEqual(["/en?at=dst:2950158", "/en?at=dst:11611368"]);
  });

  it("asks the digest's sizes: towns 8, points of interest 3, districts the API's largest 10 for the five listed", async () => {
    const { m } = await search("Berlin", berlin);
    const asked = m.calls.filter((c) => c.url.pathname === "/v1/places" || c.url.pathname === "/v1/pois").map((c) => `${c.url.pathname}?${c.url.searchParams.toString()}`).sort();
    expect(asked).toEqual(["/v1/places?q=Berlin&kind=locality&limit=10&lang=de", "/v1/places?q=Berlin&kind=municipality&limit=8&lang=de", "/v1/pois?name=Berlin&limit=3&lang=de"]);
  });

  it("Köln as today: the town and its one district, no point of interest", async () => {
    const koeln = placeApi([town("Köln", "05315000", "koeln")], [locality(2886231, "Kölnische Höfe", "Kaperich")], []);
    const html = await page("de", "Köln", koeln);
    expect(names(html, "place")).toEqual(["Köln"]);
    expect(names(html, "area")).toEqual(["Kölnische Höfe, Kaperich"]);
    expect(hrefs(html, "area")).toEqual(["/de?at=dst:2886231"]);
    expect(first(html, ".ss-group--poi")).toBeNull();
  });

  it("SYNTHETIC: one word offers a point of interest by its exact name only; one bearing the town's very name is not offered", async () => {
    const koeln = placeApi([town("Köln", "05315000", "koeln")], [], [poi(1, "Köln", "Köln"), poi(2, "Kölner Dom", "Köln"), poi(3, "Köln Arcaden", "Köln")]);
    expect(first(await page("de", "Köln", koeln), ".ss-group--poi")).toBeNull();
    const turm = placeApi([], [], [poi(4, "Kölnturm", "Köln"), poi(5, "Kölnturm Café", "Köln")]);
    expect(names(await page("de", "Kölnturm", turm), "poi")).toEqual(["Kölnturm"]);
  });

  it("SYNTHETIC: more words: points of interest fill the room the towns leave, after them", async () => {
    const dom = placeApi([town("Köln", "05315000", "koeln")], [], [poi(2, "Kölner Dom", "Köln"), poi(6, "Kölner Domblick", "Köln"), poi(7, "Kölner Dom Café", "Köln")]);
    expect(names(await page("de", "Kölner Dom", dom), "poi")).toEqual(["Kölner Dom", "Kölner Domblick", "Kölner Dom Café"]);
  });

  it("a locality the API gives without a GeoNames key is no city district (an island): not listed, nothing said missing", async () => {
    const island = { id: "i1", name: "Kölnsand", kind: "locality", location: { lat: 54.5, lon: 8.6 }, sourceFamily: "bkg_gvisys" };
    const api = placeApi([town("Köln", "05315000", "koeln")], [island, locality(null, "Kölnische Höfe", "Kaperich")], []);
    const { a } = await search("Köln", api);
    expect(a?.partial).toEqual([]);
    const html = await page("de", "Köln", api);
    expect(first(html, ".ss-group--area")).toBeNull();
    expect(names(html, "place")).toEqual(["Köln"]);
  });

  it("only a district whose name is the text or begins with it is listed, as the digest's: a part match is not", async () => {
    const api = placeApi([], [locality(9100001, "Alt-Mitte", "Neustadt"), locality(9100002, "Mitte", "Berlin"), locality(9100003, "Neue Mitte", "Oberhausen")], []);
    const html = await page("de", "Mitte", api);
    expect(names(html, "area")).toEqual(["Mitte, Berlin"]);
  });

  it("exact names first, then the larger district, else the API's order; five of the ten asked", async () => {
    const sized = (geonameId: number, name: string, partOf: string, population?: number) => ({ ...locality(geonameId, name, partOf), ...(population === undefined ? {} : { population }) });
    const api = placeApi(
      [],
      [
        sized(9200001, "Mittelfeld", "Hannover", 9000),
        sized(9200002, "Mitte", "Bremerhaven", 3000),
        sized(9200003, "Mitte", "Berlin", 380000),
        sized(9200004, "Mitte", "Hameln"),
        sized(9200005, "Mittelstadt", "Reutlingen", 3000),
        sized(9200006, "Mittelberg", "Oy-Mittelberg"),
        sized(9200007, "Mitte", "Kassel", 9000),
      ],
      [],
    );
    const html = await page("de", "Mitte", api);
    expect(names(html, "area")).toEqual(["Mitte, Berlin", "Mitte, Kassel", "Mitte, Bremerhaven", "Mitte, Hameln", "Mittelfeld, Hannover"]);
  });

  it("a query shorter than three letters or of digits alone asks no districts, as the digest's", async () => {
    for (const q of ["Kö", "12345"]) {
      const { m, a } = await search(q, placeApi([], [locality(9300001, "Kötz", "Kötz")], []));
      expect(m.calls.some((c) => c.url.pathname === "/v1/places" && c.url.searchParams.get("kind") === "locality")).toBe(false);
      // "12345" still lists its address and postcode areas (their own reads), never a district
      expect(a?.groups.find((g) => g.kind === "area")?.hits.some((h) => h.href.includes("dst:")) ?? false).toBe(false);
    }
  });

  it("the points of interest not answering: the towns and districts still listed, the points of interest said missing", async () => {
    const { a } = await search("Berlin", placeApi([town("Berlin", "11000000", "berlin")], [locality(2950158, "Berlin", "Seedorf")], null));
    expect(kinds(a)).toEqual(expect.arrayContaining(["place", "area"]));
    expect(a?.partial).toEqual(["poi"]);
  });

  it("the districts not answering: the towns still listed, areas said missing", async () => {
    const api = { ...placeApi([town("Berlin", "11000000", "berlin")], [], []), listPlaces: (u: URL) => (u.searchParams.get("kind") === "locality" ? problem(500, "internal") : ok({ data: [town("Berlin", "11000000", "berlin")], meta: placesMeta() })) };
    const { a } = await search("Berlin", api);
    expect(kinds(a)).toContain("place");
    expect(a?.partial).toEqual(["area"]);
  });
});
