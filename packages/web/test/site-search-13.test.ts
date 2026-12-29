/**
 * The site search from viafrei-api (viafrei-web#13): the digest's kinds (motorways, roads,
 * places, stations, exits, addresses, points of interest) read from the API and written in the digest's answer, merged
 * with the shell's own kinds as before. Each outcome: found, empty, no query, the API down, one kind failing, an answer
 * without those fields (those kinds said missing, never guessed), and a family whose line the answer does
 * not carry (withheld: not named). The words in all 22 languages, no fuel anywhere, and one generated golden.
 *
 * FIXTURE: the station entry fields, `with_exits` and the place and point-of-interest fields are released (the contract at
 * ecee25e5) but not in the recorded answers; their answers here are built from the recorded ones (the motorway list, the station list's attribution) with SYNTHETIC rows, said where.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { searchApi } from "../src/features/search/api-search.js";
import { type SearchAsk, SEARCHED_KINDS } from "../src/features/search/kinds.js";
import { SEARCH_RESULTS_DEADLINE_MS } from "../src/features/search/limits.js";
import { setLogSink } from "../src/lib/log.js";
import { resolveSearchPage } from "../src/features/search/page.js";
import { siteSearch } from "../src/features/search/search.js";
import { namesStations } from "../src/features/search/stations.js";
import { createSearchApiCache } from "../src/features/search/store.js";
import { t } from "../src/i18n/index.js";
import { type Lang, LIVE_LANGS as LANGS } from "../src/site/pages.js";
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
const FIELDS = ["PlaceItem.slug", "Poi.id"];

type Respond = Readonly<Record<string, (url: URL) => MockReply>>;
let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
/** The API with the released fields the recordings lack (SYNTHETIC rows), or as the recordings and the contract's examples serve it (`today`). */
const apiOf = (r: Respond = {}, today = false) => {
  const m = createApiMock({
    ...(today ? {} : { fields: FIELDS }),
    respond: { ...(today ? {} : { listCatalogue: catalogue, listMotorways: (u: URL) => ok(u.searchParams.get("with_exits") === "true" ? withExits() : snap("listMotorways")) }), ...r },
  });
  mocks.push(m);
  return { m, cache: createSearchApiCache(API_BASE, { fetchImpl: m.fetch, env: {}, now: () => NOW.getTime() }) };
};
const PAGE: SearchAsk = { mode: "page", kind: null, page: 1 };
const search = async (lang: Lang, q: string, r: Respond = {}, today = false) => {
  const { m, cache } = apiOf(r, today);
  const a = await searchApi(lang, q, PAGE, { cache, deadlineMs: SEARCH_RESULTS_DEADLINE_MS });
  return { m, a };
};
const page = async (lang: Lang, q: string, r: Respond = {}, today = false) => {
  const { m, cache } = apiOf(r, today);
  const { html } = await resolveSearchPage(lang, new URLSearchParams({ q }), { cache });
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
    expect(exit?.hits.map((h) => h.name)).toEqual(["Köln-Mülheim"]);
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
    expect(await searchApi("de", "!!!", PAGE, { cache })).toBeNull();
  });

  it("unavailable: with every kind of the API out the page says the search is not available, never that nothing was found, and is a 503", async () => {
    const { a } = await search("de", "Köln", KINDS_DOWN(() => problem(503, "upstream-unavailable")));
    expect(a?.groups).toEqual([]);
    // the place list answers places, areas and points of interest at once (viafrei-web#90): all three are said missing
    expect(a?.partial).toEqual(["motorway", "road", "place", "station", "exit", "area", "poi"]);
    const down = KINDS_DOWN(() => problem(503, "upstream-unavailable"));
    const answer = (q: string) => resolveSearchPage("de", new URLSearchParams(q), { cache: apiOf(down).cache });
    // of "Qxzv" the site holds nothing itself; asked for one kind alone, and that one out, it is the same
    for (const q of ["q=Qxzv", "q=Qxzv&kind=station"]) {
      const none = await answer(q);
      expect(tx(none.html, ".ss-none__say"), q).toBe(t("de", "search.unavailable"));
      expect(first(none.html, ".ss-partial"), q).toBeNull();
      expect(none.code, q).toEqual({ status: 503, headers: expect.objectContaining({ "retry-after": expect.stringMatching(/^[1-9]\d*$/u), "cache-control": "no-store" }) });
    }
    // a page or an article of the site's own found beside the kinds that are out is a page
    const own = await answer("q=K%C3%B6ln");
    expect(own.code).toBeUndefined();
    expect(tx(own.html, ".ss-partial")).toBe(t("de", "search.partial"));
    // a kind of the site's own asks the API nothing: finding none there is an answer
    expect((await answer("q=Qxzv&kind=news")).code).toBeUndefined();
  });

  it("busy: a search that would read the API reads nothing and says it is not available, with the measured time; the site's own kinds and the hint are answered as always", async () => {
    const lines: Record<string, unknown>[] = [];
    const unsink = setLogSink((l) => void lines.push(JSON.parse(l) as Record<string, unknown>));
    try {
      const { m, cache } = apiOf({});
      const ask = (q: string) => resolveSearchPage("de", new URLSearchParams(q), { cache }, () => ({ busyBy: "page", expectedWaitMs: 4000, retryAfterS: 17 }));
      for (const q of ["q=K%C3%B6ln", "q=K%C3%B6ln&kind=station"]) {
        const r = await ask(q);
        expect(tx(r.html, ".ss-none__say"), q).toBe(t("de", "search.unavailable"));
        expect(r.code, q).toEqual({ status: 503, headers: expect.objectContaining({ "retry-after": "17", "cache-control": "no-store" }) });
      }
      expect(m.calls).toEqual([]);
      expect(lines.filter((l) => l["kind"] === "page_busy")).toEqual([1, 2].map(() => expect.objectContaining({ level: 40, key: "/:lang/search", busyBy: "page", expectedWaitMs: 4000, retryAfterS: 17 })));
      expect(JSON.stringify(lines)).not.toContain("ln");
      for (const q of ["", "q=K", "q=Qxzv&kind=news"]) expect((await ask(q)).code, q).toBeUndefined();
    } finally {
      unsink();
    }
  });

  it("some kinds out and none of the others found anything: nothing found, some results not shown, and a page (200)", async () => {
    const r = await resolveSearchPage("de", new URLSearchParams("q=Qxzv"), { cache: apiOf({ listPlaces: () => problem(500, "internal"), listPois: () => problem(500, "internal") }).cache });
    expect(tx(r.html, ".ss-none__say")).toBe(t("de", "search.none", { q: "Qxzv" }));
    expect(tx(r.html, ".ss-partial")).toBe(t("de", "search.partial"));
    expect(r.code).toBeUndefined();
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
    const r = await siteSearch("de", "Köln", { mode: "suggest" }, { cache });
    expect(r?.groups.map((g) => g.kind)).toEqual(expect.arrayContaining(["place", "station"]));
    expect(SEARCHED_KINDS).toEqual(["motorway", "road", "place", "station", "exit", "area", "poi"]);
  });
});

describe("the search's words and the fuel rule", () => {
  it.each([...LANGS])("%s says every API kind, the partial line and the empty state in its own words", (lang: Lang) => {
    for (const k of SEARCHED_KINDS) expect(t(lang, `search.kind.${k}`).trim(), `${lang} ${k}`).not.toBe("");
    for (const k of ["search.partial", "search.unavailable", "search.motorwayIndex", "search.hint"] as const) expect(t(lang, k).trim(), `${lang} ${k}`).not.toBe("");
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
