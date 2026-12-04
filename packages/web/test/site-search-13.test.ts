/**
 * The site search from viafrei-api (viafrei-web#13, `WEB_API_SOURCES` `search`): the digest's kinds (motorways, roads,
 * places, stations, exits, addresses, points of interest) read from the API and written in the digest's answer, merged
 * with the shell's own kinds as before. Each outcome: found, empty, no query, the API down, one kind failing, the API
 * without the proposals (those kinds said missing, never guessed), and a family whose line the answer does
 * not carry (withheld: not named). The words in all 22 languages, no fuel anywhere, and one generated golden.
 *
 * FIXTURE: the API serves the catalogue (since group 1) but not yet the proposed station entry fields, `with_exits` or
 * the place and point-of-interest fields; their answers here are built from the recorded ones (the motorway list, the station list's attribution) with SYNTHETIC rows, said where.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { API_SEARCH_KINDS, apiSiteSearch, createSearchApiCache, namesStations, SEARCH_RESULTS_DEADLINE_MS, type ApiSearchAsk } from "../src/blocks/site-search.js";
import { t } from "../src/i18n/index.js";
import { API_SOURCE_GROUPS } from "../src/lib/env.js";
import { resolveSearchPage } from "../src/lib/search-page.js";
import { siteSearch } from "../src/lib/site-search.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Body = { data: unknown; meta: { generatedAt: string; attribution: { family: string }[] } & Record<string, unknown>; links?: unknown };
const snap = (id: string): Body => {
  const s = snapshotOf<Body>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date(snap("listMotorways").meta.generatedAt);
/** No digest: the shell's own kinds answer, the digest's kinds come from the API or not at all. */
const NO_DIGEST = { baseUrl: "http://127.0.0.1:9", timeoutMs: 50 };
const FUEL = /tankerk(?:ö|oe)nig|MTS-K|fuel-price|\bfuel\b|tankstelle/iu;

/** FIXTURE, SYNTHETIC junctions: the recorded motorway list, the A3 and the A4 with a few exits and the Kreuz they share. */
const withExits = (): Body => {
  const s = snap("listMotorways");
  const j = (id: string, number: string | null, name: string, kind: string, lat: number, lon: number) => ({ id, number, name, kind, state: "05", lat, lon });
  const exits: Record<string, unknown[]> = {
    A3: [j("a3-24", "24", "Köln-Mülheim", "junction", 50.97, 7.03), j("a3-25", "25", "AK Köln-Ost", "interchange", 50.95, 7.05), j("a3-26", "26", "Köln-Dellbrück", "junction", 50.98, 7.06)],
    A4: [j("a4-12", "12", "Köln-Ost", "interchange", 50.951, 7.051), j("a4-13", "13", "Refrath", "junction", 50.96, 7.1)],
  };
  s.data = (s.data as Record<string, unknown>[]).map((r) => ({ ...r, exits: exits[String(r["road"])] ?? [] }));
  return s;
};
/** FIXTURE, SYNTHETIC catalogue entries: the station pages with the proposed fields, credited as the recorded station list is. */
const catalogue = (url: URL): MockReply => {
  const kind = url.pathname.split("/").pop() ?? "";
  const stations = snap("listStations");
  const meta = { ...stations.meta, attribution: kind === "stations" ? stations.meta.attribution : [] };
  const st = (slug: string, name: string, town: string, category: number) => ({ slug, lastModified: null, name, town, category, sourceFamily: "delfi_static" });
  const items =
    kind === "stations"
      ? [st("koeln-hbf", "Köln Hbf", "Köln", 1), st("koeln-messe-deutz", "Köln Messe/Deutz", "Köln", 1), st("koeln-west", "Köln West", "Köln", 4), st("aachen-hbf", "Aachen Hbf", "Aachen", 2)]
      : kind === "roads"
        ? ["b55", "b59", "nw/l185", "by/s5"].map((slug) => ({ slug, lastModified: null }))
        : [];
  return ok({ data: { kind, total: items.length, items }, meta, links: { self: url.toString() } });
};
const OFFERED = ["listCatalogue", "listMotorways.with_exits"];
const FIELDS = ["PlaceItem.slug", "Poi.id"];

type Respond = Readonly<Record<string, (url: URL) => MockReply>>;
let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
/** The API as it will be (the proposals offered), or as the contract serves it (`today`: none of them). */
const apiOf = (r: Respond = {}, today = false) => {
  const m = createApiMock({
    offered: today ? [] : OFFERED,
    ...(today ? {} : { fields: FIELDS }),
    respond: { ...(today ? {} : { listCatalogue: catalogue, listMotorways: (u: URL) => ok(u.searchParams.get("with_exits") === "true" ? withExits() : snap("listMotorways")) }), ...r },
  });
  mocks.push(m);
  return { m, cache: createSearchApiCache(API_BASE, { fetchImpl: m.fetch, env: {}, now: () => NOW.getTime() }) };
};
const PAGE: ApiSearchAsk = { full: true, kind: null, page: 1 };
const search = async (lang: Lang, q: string, r: Respond = {}, today = false) => {
  const { m, cache } = apiOf(r, today);
  const a = await apiSiteSearch(lang, q, PAGE, { cache, deadlineMs: SEARCH_RESULTS_DEADLINE_MS });
  return { m, a };
};
const page = async (lang: Lang, q: string, r: Respond = {}, today = false) => {
  const { m, cache } = apiOf(r, today);
  const { html } = await resolveSearchPage(lang, new URLSearchParams({ q }), NO_DIGEST, { cache });
  return { m, html };
};
const tx = (html: string, sel: string): string => {
  const e = first(html, sel);
  return e === null ? "" : text(e);
};
const hrefs = (html: string, kind: string) => all(first(html, `.ss-group--${kind}`) ?? "", "a.place-opt").map((a) => a.attrs["href"]);
const names = (html: string, kind: string) => all(first(html, `.ss-group--${kind}`) ?? "", ".place-opt__name").map(text);
const KINDS_DOWN = (r: (u: URL) => MockReply): Respond => Object.fromEntries(["listMotorways", "listCatalogue", "listPlaces", "listPois", "listAddresses"].map((k) => [k, r]));

describe("the site search from the API", () => {
  it("search is a group of its own", () => {
    expect(API_SOURCE_GROUPS).toContain("search");
  });

  it("finds a motorway by its number, the whole one first, and links its page; reads each held list once", async () => {
    const { m, html } = await page("de", "A3");
    expect(names(html, "motorway")[0]).toBe("A3");
    expect(hrefs(html, "motorway")[0]).toBe("/de/autobahn/a3");
    // "A3" names a motorway: no exit is asked by name, no address (no street and number)
    expect(first(html, ".ss-group--exit")).toBeNull();
    const asked = m.calls.map((c) => `${c.url.pathname}?${c.url.searchParams.toString()}`).sort();
    expect(asked).toEqual(
      [
        "/v1/catalogue/roads?limit=50000&lang=de",
        "/v1/catalogue/stations?limit=50000&lang=de",
        "/v1/motorways?lang=de",
        "/v1/motorways?with_exits=true&lang=de",
        "/v1/places?q=A3&kind=municipality&limit=8&lang=de",
        "/v1/places?q=A3&kind=locality&limit=5&lang=de",
        "/v1/pois?name=A3&limit=3&lang=de",
      ].sort(),
    );
    expect(m.calls.some((c) => /fuel/u.test(c.url.pathname))).toBe(false);
  });

  it("finds a Gemeinde with its page and the home's cards at it, its Land said; a station by name, the larger first", async () => {
    const { html } = await page("de", "Köln");
    expect(hrefs(html, "place")).toEqual(["/de/place/koeln"]);
    expect(all(first(html, ".ss-group--place") ?? "", "a.ss-alt").map((a) => a.attrs["href"])).toEqual(["/de?at=ags:05315000"]);
    expect(tx(html, ".ss-group--place .place-opt__where")).toBe("· Nordrhein-Westfalen");
    expect(names(html, "station")).toEqual(["Köln Hbf", "Köln Messe/Deutz", "Köln West"]);
    expect(hrefs(html, "station")[0]).toBe("/de/station/koeln-hbf");
    // the shown names' credit lines: the Gemeinde's register and the station list's, each once
    const credits = all(html, ".site-results p.credit").map(text);
    expect(credits.some((c) => /BKG/u.test(c))).toBe(true);
    expect(credits.some((c) => /DELFI/u.test(c))).toBe(true);
    expect(new Set(credits).size).toBe(credits.length);
  });

  it("finds an interchange by its word, once, linked at the first motorway's page, the motorways it joins beside it", async () => {
    const { html } = await page("de", "Kreuz Köln-Ost");
    expect(names(html, "exit")).toEqual(["Köln-Ost"]);
    expect(hrefs(html, "exit")).toEqual(["/de/autobahn/a3/exit-25-koeln-ost"]);
    expect(tx(html, ".ss-group--exit .place-opt__where")).toBe("· A3 · A4");
  });

  it("lists a motorway's junctions nearest a place typed after it", async () => {
    const { a } = await search("de", "A3 Mülheim");
    const exit = a?.groups.find((g) => g.kind === "exit");
    expect(all(exit?.items ?? "", ".place-opt__name").map(text)).toEqual(["Köln-Mülheim"]);
  });

  it("finds a Bundesstraße and a Landesstraße by number, the Land said beside it", async () => {
    const { html } = await page("de", "L185");
    expect(hrefs(html, "road")).toEqual(["/de/road/nw/l185"]);
    expect(tx(html, ".ss-group--road .place-opt__where")).toBe("· Nordrhein-Westfalen");
    expect(hrefs((await page("de", "B5")).html, "road")).toEqual(["/de/road/b55", "/de/road/b59"]);
  });

  it("finds an address at its postcode, never at its point", async () => {
    const { html } = await page("de", "Domkloster 4");
    expect(hrefs(html, "area")).toEqual(["/de?at=plz:50667"]);
    expect(html).not.toMatch(/50\.941|6\.957/u);
  });

  it("empty: what answers nothing is said, with the motorway index; the API's kinds are not said missing", async () => {
    const { html } = await page("de", "Qxzv", { listPlaces: () => ok({ ...snap("listPlaces"), data: [] }), listPois: () => ok({ ...snap("listPois"), data: [] }) });
    expect(first(html, ".ss-none")).not.toBeNull();
    expect(tx(html, ".ss-none__say")).toBe(t("de", "search.none", { q: "Qxzv" }));
    expect(first(html, ".ss-partial")).toBeNull();
  });

  it("no query: an empty box asks nothing, one letter is the hint, a text that folds to nothing is no answer", async () => {
    const { m, html } = await page("de", "");
    expect(html).toBe("");
    expect((await page("de", "A")).html).toContain("ss-hint");
    expect(m.calls).toEqual([]);
    const { cache } = apiOf();
    expect(await apiSiteSearch("de", "!!!", PAGE, { cache })).toBeNull();
  });

  it("unavailable: the API down leaves every one of its kinds out and says some results are not shown", async () => {
    const { a } = await search("de", "Köln", KINDS_DOWN(() => problem(503, "upstream-unavailable")));
    expect(a?.groups).toEqual([]);
    // the place list answers places, areas and points of interest at once (viafrei-web#90): all three are said missing
    expect(a?.partial).toEqual(["motorway", "road", "place", "station", "exit", "area", "poi"]);
    const { html } = await page("de", "Köln", KINDS_DOWN(() => problem(503, "upstream-unavailable")));
    expect(tx(html, ".ss-partial")).toBe(t("de", "search.partial"));
  });

  it("error: one kind failing is said missing, the others answer", async () => {
    const { a } = await search("de", "Köln", { listPlaces: () => problem(500, "internal") });
    // one place list, as the digest's: its read failing leaves out its three kinds (viafrei-web#90)
    expect(a?.partial).toEqual(["place", "area", "poi"]);
    expect(a?.groups.map((g) => g.kind)).toContain("station");
  });

  it("an answer without its meta frame is no answer: that kind is said missing", async () => {
    const { a } = await search("de", "Köln", { listPlaces: () => ok({ data: [] }) });
    expect(a?.partial).toEqual(["place", "area", "poi"]);
  });

  it("the contract's API: the kinds that need a proposal are said missing, never guessed; the motorways answer", async () => {
    const { a } = await search("de", "Köln", {}, true);
    // the contract's catalogue example is one page of a longer list (hasMore), served again for every cursor: a list
    // that cannot be read whole is missing, never searched cut (viafrei-web#90); with_exits is served since ecee25e5
    expect(a?.partial).toEqual(["road", "station"]);
    // without the proposed slug and id a Gemeinde and a point of interest have no address to link: not listed
    expect(a?.groups.map((g) => g.kind)).toEqual([]);
    const { a: road } = await search("de", "A3", {}, true);
    expect(road?.groups.map((g) => g.kind)).toEqual(["motorway"]);
  });

  it("namesStations: an empty catalogue or one naming a station can be searched; entries without a name cannot", () => {
    expect(namesStations({ items: [] })).toBe(true);
    expect(namesStations({ items: [{ slug: "beispielstadt-hbf", name: "Beispielstadt Hbf" }, { slug: "x" }] })).toBe(true);
    expect(namesStations({ items: [{ slug: "beispielstadt-hbf", lastModified: null }] })).toBe(false);
    expect(namesStations({ items: [{ slug: "beispielstadt-hbf", name: "" }] })).toBe(false);
    expect(namesStations(null)).toBe(true);
    expect(namesStations({ items: [{ slug: "beispielstadt-hbf", name: null, sourceFamily: null }] })).toBe(false);
  });

  it("withheld: a name whose family's line the answer does not carry is not named", async () => {
    const bare = (u: URL): MockReply => {
      const r = catalogue(u);
      const b = r.body as Body;
      return { ...r, body: { ...b, meta: { ...b.meta, attribution: [] } } };
    };
    const { a } = await search("de", "Köln Hbf", { listCatalogue: bare });
    expect(a?.groups.find((g) => g.kind === "station")).toBeUndefined();
    expect(a?.partial).toEqual([]);
  });

  it("asks the digest nothing and keeps the shell's own kinds", async () => {
    const { cache } = apiOf();
    const r = await siteSearch("de", "Köln", NO_DIGEST, { mode: "suggest" }, { cache });
    expect(r?.groups.map((g) => g.kind)).toEqual(expect.arrayContaining(["place", "station"]));
    expect(API_SEARCH_KINDS).toEqual(["motorway", "road", "place", "station", "exit", "area", "poi"]);
  });
});

describe("the search's words and the fuel rule", () => {
  it.each([...LANGS])("%s says every API kind, the partial line and the empty state in its own words", (lang: Lang) => {
    for (const k of API_SEARCH_KINDS) expect(t(lang, `search.kind.${k}`).trim(), `${lang} ${k}`).not.toBe("");
    for (const k of ["search.partial", "search.motorwayIndex", "search.hint"] as const) expect(t(lang, k).trim(), `${lang} ${k}`).not.toBe("");
    expect(t(lang, "search.none", { q: "Qxzv" })).toContain("Qxzv");
  });

  it.each([...LANGS])("%s: the results name no fuel station and ask no fuel operation", async (lang: Lang) => {
    for (const q of ["Köln", "A3", "Shell", "Aral Tankstelle"]) {
      const { m, html } = await page(lang, q);
      expect(html, `${lang} ${q}`).not.toMatch(FUEL);
      expect(m.calls.some((c) => /fuel/u.test(c.url.pathname)), `${lang} ${q}`).toBe(false);
    }
  });

  it("matches the golden of the German and English results from the recorded answers and the fixtures", async () => {
    const lines: string[] = [];
    for (const lang of ["de", "en"] as const) for (const q of ["Köln", "A3", "Kreuz Köln-Ost", "L185", "Domkloster 4"]) lines.push(`${lang}\t${q}\t${(await page(lang, q)).html}`);
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__golden__/site-search-13.tsv");
  });
});
