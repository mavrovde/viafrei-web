/**
 * viafrei-web#90: a typed postcode, as today's search answers it. The digest listed a five-digit query as the area
 * "code town", the home at the postcode (`?at=plz:<code>`); the API serves it as `listPlaces` kind postcode (at most
 * one row, its `PlaceItem.postcode` the digits), computed from OpenStreetMap's addresses and credited ODbL with the
 * § 4.6 offer (`shareAlikeOffer`) in its attribution.
 *
 * Proven here: a five-digit query asks the postcode read once (limit 1, no cursor, never for a prefix or a longer
 * text) and lists its row with the OSM credit and the offer; an empty answer lists nothing and owes neither; a row the
 * address read already gives the postcode is listed once; the read failing says the areas missing.
 *
 * The pinned contract's `listPlaces` kind enum carries postcode (viafrei-api #384); the mock refuses a value outside
 * it (lesson §345).
 *
 * FIXTURE: SYNTHETIC postcode rows in the recorded `listPlaces` frame; the osm attribution is the recorded one of
 * `describeLocation` (production, 2026-12-01).
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { searchApi } from "../src/features/search/api-search.js";
import type { SearchAsk } from "../src/features/search/kinds.js";
import { SEARCH_RESULTS_DEADLINE_MS } from "../src/features/search/limits.js";
import { createSearchApiCache } from "../src/features/search/store.js";
import { resolveSearchPage } from "../src/features/search/page.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Attribution = { family: string; shareAlike: boolean; shareAlikeOffer: string | null } & Record<string, unknown>;
type Body = { data: unknown; meta: { generatedAt: string; attribution: Attribution[] } & Record<string, unknown> };
const snap = (id: string): Body => {
  const s = snapshotOf<Body>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date(snap("listMotorways").meta.generatedAt);
const PAGE: SearchAsk = { mode: "page", kind: null, page: 1 };

const OSM = snap("describeLocation").meta.attribution.find((a) => a.family === "osm");
if (OSM === undefined) throw new Error("no recorded osm attribution");
/** The postcode answer's frame: the recorded listPlaces meta crediting OpenStreetMap alone (an empty answer credits none). */
const postcodeMeta = (rows: number) => ({ ...snap("listPlaces").meta, attribution: rows === 0 ? [] : [OSM] });
/** A SYNTHETIC postcode row as the API's PlaceItem gives it (kind postcode, id postcode:<digits>). */
const postcodeRow = (code: string, town: string) => ({ id: `postcode:${code}`, name: town, kind: "postcode", postcode: code, location: { lat: 52.53, lon: 13.38 }, sourceFamily: "osm" });

/** listPlaces: the postcode kind answers `rows` (honouring its limit), every other kind nothing; listPois nothing. */
const placeApi = (rows: unknown[] | null) => ({
  listPlaces: (u: URL) => {
    if (u.searchParams.get("kind") !== "postcode") return ok({ data: [], meta: snap("listPlaces").meta });
    if (rows === null) return problem(503, "upstream-unavailable");
    const data = rows.slice(0, Number(u.searchParams.get("limit") ?? "5"));
    return ok({ data, meta: postcodeMeta(data.length) });
  },
  listPois: () => ok({ data: [], meta: snap("listPois").meta }),
  listAddresses: () => ok({ data: { addresses: [] }, meta: { ...snap("listPlaces").meta, attribution: [] } }),
});

type Respond = Readonly<Record<string, (url: URL) => MockReply>>;
let mocks: ApiMock[] = [];
afterEach(() => {
  // each test's own mocks only: a refused request fails its test, never the next one
  const held = mocks;
  mocks = [];
  for (const m of held) m.assertClean();
});
const apiOf = (r: Respond) => {
  const m = createApiMock({
    offered: ["listCatalogue", "listMotorways.with_exits"],
    fields: ["PlaceItem.slug", "Poi.id"],
    respond: {
      listCatalogue: (u: URL) => ok({ data: { kind: u.pathname.split("/").pop() ?? "", total: 0, items: [] }, meta: { ...snap("listStations").meta, attribution: [], page: { limit: 1000, hasMore: false, nextCursor: null } } }),
      listMotorways: () => ok({ ...snap("listMotorways"), data: (snap("listMotorways").data as Record<string, unknown>[]).map((x) => ({ ...x, exits: [] })) }),
      ...r,
    },
  });
  mocks.push(m);
  return { m, cache: createSearchApiCache(API_BASE, { fetchImpl: m.fetch, env: {}, now: () => NOW.getTime() }) };
};
const search = async (q: string, r: Respond) => {
  const { m, cache } = apiOf(r);
  return { m, a: await searchApi("de", q, PAGE, { cache, deadlineMs: SEARCH_RESULTS_DEADLINE_MS }) };
};
const page = async (q: string, r: Respond) => {
  const { cache } = apiOf(r);
  return (await resolveSearchPage("en", new URLSearchParams({ q }), { cache })).html;
};
const names = (html: string) => all(first(html, ".ss-group--area") ?? "", ".place-opt__name").map(text);
const hrefs = (html: string) => all(first(html, ".ss-group--area") ?? "", "a.place-opt").map((a) => a.attrs["href"]);
const postcodeAsks = (m: ApiMock) => m.calls.filter((c) => c.url.pathname === "/v1/places" && c.url.searchParams.get("kind") === "postcode").map((c) => c.url.searchParams.toString());

describe("viafrei-web#90: a typed postcode", () => {
  it("asks the postcode read once, for the five digits alone: limit 1, no cursor", async () => {
    const { m } = await search("10115", placeApi([postcodeRow("10115", "Berlin")]));
    expect(postcodeAsks(m)).toEqual(["q=10115&kind=postcode&limit=1&lang=de"]);
  });

  it("never for a prefix, a longer number or a name", async () => {
    for (const q of ["1011", "101150", "10115 Berlin", "Berlin"]) {
      const { m } = await search(q, placeApi([postcodeRow("10115", "Berlin")]));
      expect(postcodeAsks(m), q).toEqual([]);
    }
  });

  it("lists its one row as the area 'code town', the home at the postcode, with the OSM credit and the § 4.6 offer", async () => {
    const api = placeApi([postcodeRow("10115", "Berlin")]);
    const { a } = await search("10115", api);
    expect(a?.groups.find((g) => g.kind === "area")?.total).toBe(1);
    expect(a?.partial).toEqual([]);
    const html = await page("10115", api);
    expect(names(html)).toEqual(["10115 Berlin"]);
    expect(hrefs(html)).toEqual(["/en?at=plz:10115"]);
    expect(html).toContain("OpenStreetMap");
    const offer = first(html, ".qa-answer__offer");
    if (offer === null) throw new Error("no offer");
    expect(text(offer)).toMatch(/ODbL 1\.0/u);
    expect(all(offer, "a").map((x) => x.attrs["href"])).toEqual([OSM.shareAlikeOffer]);
  });

  it("a postcode no town names lists the code alone", async () => {
    const html = await page("99999", placeApi([postcodeRow("99999", "99999")]));
    expect(names(html)).toEqual(["99999"]);
  });

  it("an empty answer lists no area and owes no credit or offer", async () => {
    const { a } = await search("00001", placeApi([]));
    expect(a?.groups.find((g) => g.kind === "area")).toBeUndefined();
    expect(a?.partial).toEqual([]);
    const html = await page("00001", placeApi([]));
    expect(first(html, ".ss-group--area")).toBeNull();
    expect(first(html, ".qa-answer__offer")).toBeNull();
    expect(html).not.toContain("OpenStreetMap");
  });

  it("a row for other digits than asked is not listed", async () => {
    const html = await page("10115", placeApi([postcodeRow("10117", "Berlin")]));
    expect(first(html, ".ss-group--area")).toBeNull();
    expect(first(html, ".qa-answer__offer")).toBeNull();
  });

  it("a postcode an address already gives is listed once: the address's area first", async () => {
    const address = { street: "Invalidenstraße", number: "1", postcode: "10115", place: "Berlin", sourceFamily: "osm" };
    const api = { ...placeApi([postcodeRow("10115", "Berlin")]), listAddresses: () => ok({ data: { addresses: [address] }, meta: { ...snap("listPlaces").meta, attribution: [OSM] } }) };
    const html = await page("10115", api);
    expect(names(html)).toEqual(["Invalidenstraße 1, Berlin"]);
    expect(hrefs(html)).toEqual(["/en?at=plz:10115"]);
  });

  it("the postcode read failing says the areas missing, never a guessed row", async () => {
    const { a } = await search("10115", placeApi(null));
    expect(a?.groups.find((g) => g.kind === "area")).toBeUndefined();
    expect(a?.partial).toContain("area");
  });
});
