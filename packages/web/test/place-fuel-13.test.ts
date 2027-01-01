/**
 * The place fuel card's prices from viafrei-api (viafrei-web#13), under data-steward's
 * Tankerkoenig ruling (viafrei-api#345): the released, area-bounded `listFuelOptions` (radius at most 25 km, at most
 * FUEL_STATIONS_READ stations, 25 as the main app considers, which the released operation allows a key with the scope site, nearest first), read only for a person's same-origin fetch of `/fragment/place-fuel`; a crawler's or an
 * automation agent's request, a HEAD, a prefetch, a prerender or a navigation makes no API call at all. Every answer
 * carries `Cache-Control: private, no-store` and the `X-Robots-Tag`; the card shows the Tankerkönig line, linked, and the
 * MTS-K note verbatim beside the prices, or no price at all. No Tankerkönig datum is in any crawler-visible output.
 *
 * Written from the RECORDED production answers of `listFuelOptions` and `getPlaceOverview` (Köln), with the proposed
 * fields' SYNTHETIC examples where a test says so.
 */
import { readFileSync } from "node:fs";
import { all, first, text } from "@viafrei/design/testing";
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { BLOCKS_COPY, fill, plural } from "../src/blocks/copy.js";
import {
  FUEL_CARD_NEAREST,
  FUEL_MAX_RADIUS_M,
  FUEL_NONE,
  FUEL_OUTER_RADIUS_M,
  FUEL_STATIONS_READ,
  MTSK_NOTE,
  TANKERKOENIG_CREDIT,
  TANKERKOENIG_URL,
  fuelHereFromApi,
  placeFuelError,
  placeFuelRefused,
  placePointOf,
  readPlaceFuel,
  renderPlaceFuel,
} from "../src/blocks/place-fuel.js";
import { placeFuelApiRoute } from "../src/blocks/place-fuel-route.js";
import { robotsTxt, familyLines, notForCrawlersLines, assistantLines } from "../src/site/discovery.js";
import { fuelBoardSectionHtml, fuelCitiesHtml, fuelHereHtml } from "../src/lib/fuel-index.js";
import type { GeoIp } from "../src/location/geoip.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { carriesPager } from "../src/lib/card-more.js";
import { API_BASE, RELEASED, createApiMock, problem, snapshotOf, withAddedFields, type ApiMock, type MockReply } from "./api-mock.js";

type Fuel = { data: Record<string, unknown>[]; osmWithoutPrice?: unknown; meta: { generatedAt: string; attribution: Record<string, unknown>[]; notes: { condition: string[]; purpose: string[] } } & Record<string, unknown> };
const recorded = (): Fuel => {
  const s = snapshotOf<Fuel>("listFuelOptions");
  if (s === undefined) throw new Error("no recorded listFuelOptions");
  return s;
};
const NOW = new Date(recorded().meta.generatedAt);
const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
const PATH = "http://site.test/fragment/place-fuel?place=koeln&lang=de";

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const ok = (body: unknown): MockReply => ({ status: 200, body });
const setup = (respond: Readonly<Record<string, (url: URL) => MockReply>> = {}, o: { fields?: "all"; now?: () => number } = {}) => {
  const m = createApiMock({ ...(o.fields === undefined ? {} : { fields: o.fields }), respond });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, ...(o.now === undefined ? {} : { now: o.now }) }) };
};
const call = async (url: string, headers: Record<string, string>, respond: Readonly<Record<string, (url: URL) => MockReply>> = {}, method = "GET", fields?: "all") => {
  const { m, cache } = setup(respond, fields === undefined ? {} : { fields });
  const res = await placeFuelApiRoute(new Request(url, { method, headers }), { cache, timeoutMs: 2_000, now: () => NOW });
  return { m, res, body: await res.text() };
};
/** The prices a card shows, as a pump does ("1,810"): each price element's text, its last digit raised. */
const prices = (html: string): string[] => all(html, 'span.fuelst__price[aria-hidden="true"]').map((e) => (e.children.some((c) => "tag" in c && c.tag === "sup") ? text(e) : ""));
/** The released `listFuelOptions`'s own cap on `limit`, from its document. */
const fuelLimitMax = (): number => {
  const op = RELEASED.paths["/v1/fuel-options"]?.["get"] as { parameters?: { $ref?: string; name?: string; schema?: { maximum?: number } }[] } | undefined;
  const params = (RELEASED.components?.parameters ?? {}) as Readonly<Record<string, { name?: string; schema?: { maximum?: number } }>>;
  const limit = (op?.parameters ?? []).map((p) => (p.$ref === undefined ? p : params[p.$ref.split("/").pop() ?? ""])).find((p) => p?.name === "limit");
  return limit?.schema?.maximum ?? Number.NaN;
};
const fuelCalls = (m: ApiMock) => m.calls.filter((c) => c.operationId === "listFuelOptions");

/** Every Tankerkönig datum of the recorded answer a page could leak: ids, names, brands, prices and coordinates. */
const DATA: readonly string[] = (() => {
  const out = new Set<string>();
  for (const s of recorded().data) {
    out.add(String(s["id"]));
    if (typeof s["name"] === "string") out.add(s["name"]);
    const loc = s["location"] as { lat: number; lon: number };
    out.add(String(loc.lat));
    out.add(String(loc.lon));
    for (const p of s["prices"] as { priceEur: number }[]) {
      out.add(p.priceEur.toFixed(3));
      out.add(p.priceEur.toFixed(3).replace(".", ","));
    }
  }
  return [...out];
})();
const MARKERS = /tankerk(?:ö|oe)nig|MTS-K|creativecommons\.tankerkoenig|fuelst__/iu;
const leaks = (text: string): string[] => [...DATA.filter((d) => text.includes(d)), ...(MARKERS.test(text) ? [String(MARKERS.exec(text)?.[0])] : [])];

const expectPrivate = (res: Response) => {
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive, nosnippet");
};

describe("the fuel fragment from the API: a person's view", () => {
  it("reads the place's point, then the area-bounded list: the nearest stations, the prices, the line and the note verbatim", async () => {
    const { m, res, body } = await call(PATH, PERSON);
    expect(res.status).toBe(200);
    expectPrivate(res);
    expect(m.calls.map((c) => c.operationId)).toEqual(["getPlaceOverview", "listFuelOptions"]);
    expect(m.calls[0]?.url.pathname).toBe("/v1/places/koeln/overview");
    const q = fuelCalls(m)[0]?.url.searchParams;
    expect(q?.get("at")).toBe("50.93333,6.95000");
    expect(q?.get("radius_m")).toBe("5000");
    expect(q?.get("limit")).toBe(String(FUEL_STATIONS_READ));
    expect(q?.get("sort")).toBe("distance");
    expect(body.startsWith('<div class="place-fuel">')).toBe(true);
    expect(body).toContain(fill(BLOCKS_COPY.de.fuel.nearest, { d: "5 km" }));
    const line = first(body, `a[href="${TANKERKOENIG_URL}"]`);
    expect(line?.attrs["rel"]).toBe("license noopener noreferrer");
    expect(line === null ? null : text(line)).toBe(TANKERKOENIG_CREDIT);
    expect(all(body, 'span.credit__note[lang="de"]').map(text)).toEqual([MTSK_NOTE]);
    // the note stands in the credit's own element, beside the prices
    expect(body).toMatch(new RegExp(`<p class="credit credit--note" lang="de"[^>]*><a [^>]+>${TANKERKOENIG_CREDIT}</a>[^]*?<span class="credit__note" lang="de">${MTSK_NOTE.replace(/[()]/gu, "\\$&")}</span></p>`, "u"));
    expect(all(body, 'th[scope="col"]').map(text)).toContain("Super E5");
    expect(prices(body)).toContain("1,810");
    expect(body).toContain("Beispiel-Tankstelle 1");
    expect(body).toContain("1,2 km");
    expect(body).toContain(BLOCKS_COPY.de.fuel.noPrice);
    expect(body).toContain(BLOCKS_COPY.de.fuel.osm);
    expect(body).toContain("OpenStreetMap");
    // no recorded price is current: nothing is marked cheapest, and the claim under the list is not made
    expect(body).not.toContain("fuelst__best");
    expect(body).not.toContain(BLOCKS_COPY.de.fuel.note);
  });

  it("the MTS-K note is marked German on a page whose answer is in another language", async () => {
    const answer = recorded();
    const { body } = await call(PATH.replace("lang=de", "lang=en"), PERSON, { listFuelOptions: () => ok({ ...answer, meta: { ...answer.meta, language: "en" } }) });
    expect(all(body, 'span.credit__note[lang="de"]').map(text)).toEqual([MTSK_NOTE]);
  });

  it("widens to the outer ring only when the inner one holds no station, and never past the ruling's bound", async () => {
    const { m, body } = await call(PATH, PERSON, { listFuelOptions: (u) => ok(u.searchParams.get("radius_m") === "5000" ? { ...recorded(), data: [] } : recorded()) });
    expect(fuelCalls(m).map((c) => c.url.searchParams.get("radius_m"))).toEqual(["5000", "10000"]);
    for (const c of fuelCalls(m)) {
      expect(Number(c.url.searchParams.get("radius_m"))).toBeLessThanOrEqual(FUEL_MAX_RADIUS_M);
      expect(Number(c.url.searchParams.get("limit"))).toBeLessThanOrEqual(FUEL_STATIONS_READ);
    }
    // the bounds, said in numbers: no read above the operation's own limit cap (25 since group 1, 10 before) or the ruling's 25 km;
    // the site reads 25, as the main app considers (FUEL_STATIONS_CONSIDERED), and above 10 every ring is within the 10 km the
    // operation allows a key with the scope site
    expect(FUEL_MAX_RADIUS_M).toBeLessThanOrEqual(25_000);
    expect(FUEL_STATIONS_READ).toBeLessThanOrEqual(fuelLimitMax());
    expect(fuelLimitMax()).toBe(25);
    expect(FUEL_STATIONS_READ).toBe(25);
    for (const c of fuelCalls(m)) expect(Number(c.url.searchParams.get("radius_m"))).toBeLessThanOrEqual(10_000);
    expect(body).toContain(fill(BLOCKS_COPY.de.fuel.nearest, { d: "10 km" }));
  });

  it("the cheapest current price of a grade is found among all 25 stations read, not the nearest ten; the card shows the nearest three plus each holder", async () => {
    // SYNTHETIC: 25 open stations 300 m apart with current prices; the cheapest E5 is the 25th, the cheapest diesel the 8th
    const at = recorded().meta.generatedAt;
    const station = (i: number): Record<string, unknown> => ({
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      name: `Station ${i}`,
      brand: `Brand${i}`,
      location: { lat: 50.9, lon: 6.9 },
      distanceM: 300 * (i + 1),
      openingState: "open",
      prices: [
        { fuel: "e5", priceEur: i === FUEL_STATIONS_READ - 1 ? 1.65 : 1.9, reportedAt: at, current: true },
        { fuel: "diesel", priceEur: i === 7 ? 1.55 : 1.8, reportedAt: at, current: true },
      ],
      sourceFamily: "tankerkoenig",
    });
    const many = { ...recorded(), data: Array.from({ length: FUEL_STATIONS_READ }, (_, i) => station(i)) };
    const { m, body } = await call(PATH, PERSON, { listFuelOptions: () => ok(many) });
    expect(fuelCalls(m)[0]?.url.searchParams.get("limit")).toBe("25");
    const shown = [...body.matchAll(/Station (\d+)/gu)].map((x) => Number(x[1]));
    expect([...new Set(shown)]).toEqual([...Array.from({ length: FUEL_CARD_NEAREST }, (_, i) => i), 7, FUEL_STATIONS_READ - 1]);
    expect(prices(body)).toContain("1,650");
    expect(body.match(/fuelst__best/gu)).toHaveLength(2);
    expect(body).toContain(BLOCKS_COPY.de.fuel.note);
    // the mark says what it compares: the stations read, by their number, in every language
    expect(all(body, "span.fuelst__best").map(text)).toEqual(["günstigste der 25 nächsten", "günstigste der 25 nächsten"]);
    for (const lang of LANGS) {
      const own = await call(PATH.replace("lang=de", `lang=${lang}`), PERSON, { listFuelOptions: () => ok(many) });
      const marks = all(own.body, "span.fuelst__best").map(text);
      expect(marks, lang).toEqual([plural(lang, BLOCKS_COPY[lang].fuel.cheapestMark, 25), plural(lang, BLOCKS_COPY[lang].fuel.cheapestMark, 25)]);
      expect(marks[0], lang).toContain("25");
    }
    // one station read is compared with none: no mark, no claim
    const one = await call(PATH, PERSON, { listFuelOptions: () => ok({ ...many, data: many.data.slice(0, 1) }) });
    expect(one.body).toContain("Station 0");
    expect(one.body).not.toContain("fuelst__best");
    expect(one.body).not.toContain(BLOCKS_COPY.de.fuel.note);
  });

  it("empty: no station in either ring is the empty root, which hides the card", async () => {
    const { m, res, body } = await call(PATH, PERSON, { listFuelOptions: () => ok({ ...recorded(), data: [] }) });
    expect(res.status).toBe(200);
    expectPrivate(res);
    expect(body).toBe(FUEL_NONE);
    expect(fuelCalls(m)).toHaveLength(2);
  });

  it("stale: a copy kept past its life when the API fails says the prices could not be asked again, with their times", async () => {
    let t = 0;
    let fail = false;
    const { cache } = setup({ listFuelOptions: () => (fail ? problem(503, "unavailable") : ok(recorded())) }, { now: () => t });
    const first = await readPlaceFuel(cache, "de", "50.93333,6.95000");
    expect(first?.read.stale).toBe(false);
    t = 60_000;
    fail = true;
    const again = await readPlaceFuel(cache, "de", "50.93333,6.95000");
    expect(again?.read.stale).toBe(true);
    const html = renderPlaceFuel("de", again!, null, NOW);
    expect(html).toContain(BLOCKS_COPY.de.fuel.stale);
    expect(html).toContain(TANKERKOENIG_CREDIT);
  });

  it("unavailable: no answer is a 502 with no body (the script shows its failed line); a place not read is a 503", async () => {
    const a = await call(PATH, PERSON, { listFuelOptions: () => problem(503, "unavailable") });
    expect([a.res.status, a.body]).toEqual([502, ""]);
    expectPrivate(a.res);
    const b = await call(PATH, PERSON, { getPlaceOverview: () => problem(503, "unavailable") });
    expect([b.res.status, b.body]).toEqual([503, ""]);
    expect(fuelCalls(b.m)).toHaveLength(0);
  });

  it("error: an answer without the ruling's line or note, or of a broken shape, shows no price", async () => {
    const noNote = recorded();
    noNote.meta.notes.purpose = [];
    const a = await call(PATH, PERSON, { listFuelOptions: () => ok(noNote) });
    expect(a.body).toBe(placeFuelError("de"));
    const otherLine = recorded();
    otherLine.meta.attribution = otherLine.meta.attribution.map((x) => (x["family"] === "tankerkoenig" ? { ...x, text: "Tankerkönig" } : x));
    expect((await call(PATH, PERSON, { listFuelOptions: () => ok(otherLine) })).body).toBe(placeFuelError("de"));
    const broken = recorded();
    broken.data = [{ id: 1 }];
    expect((await call(PATH, PERSON, { listFuelOptions: () => ok(broken) })).body).toBe(placeFuelError("de"));
    for (const body of [a.body, placeFuelError("en")]) expect(body).not.toMatch(/fuelst__|\d,\d{3}/u);
  });

  it("not found: a slug no place has, a malformed request and a pager's page are 404 with no read", async () => {
    // getPlaceOverview takes the slug (the contract at ecee25e5): its 404 is "no such place", the 404
    const a = await call(PATH, PERSON, { getPlaceOverview: () => problem(404, "not-found") });
    expect(a.res.status).toBe(404);
    expect(fuelCalls(a.m)).toHaveLength(0);
    for (const url of ["http://site.test/fragment/place-fuel?lang=de", "http://site.test/fragment/place-fuel?place=koeln&lang=xx", `${PATH}&from=4`]) {
      const r = await call(url, PERSON);
      expect(r.res.status, url).toBe(404);
      expect(r.m.calls, url).toEqual([]);
      expectPrivate(r.res);
    }
  });

  it("no pager on this path: the card read at the operation's cap carries no fold, no `data-more` and no `from` link, so the pager's 404 is never asked", async () => {
    // SYNTHETIC: as many stations as the path reads, every one priced, more than the card shows
    const at = recorded().meta.generatedAt;
    const full = {
      ...recorded(),
      data: Array.from({ length: FUEL_STATIONS_READ }, (_, i) => ({
        id: `00000000-0000-4000-8000-${String(100 + i).padStart(12, "0")}`,
        name: `Station ${String(i)}`,
        brand: null,
        location: { lat: 50.9, lon: 6.9 },
        distanceM: 300 * (i + 1),
        openingState: "open",
        prices: [{ fuel: "e5", priceEur: 1.8, reportedAt: at, current: true }],
        sourceFamily: "tankerkoenig",
      })),
      page: { limit: FUEL_STATIONS_READ, hasMore: true },
    };
    for (const lang of LANGS) {
      const { res, body } = await call(PATH.replace("lang=de", `lang=${lang}`), PERSON, { listFuelOptions: () => ok(full) });
      expect(res.status, lang).toBe(200);
      expect(carriesPager(body), lang).toBe(false);
      expect(body, lang).not.toMatch(/data-more|[?&]from=|<details(?! class="pcard__more pfold")/u);
    }
  });

  it("the visitor's grade leads the columns and orders the priced stations by it", async () => {
    const { body } = await call(`${PATH}&grade=diesel`, PERSON);
    expect(body.indexOf('<th scope="col">Diesel</th>')).toBeLessThan(body.indexOf('<th scope="col">Super E5</th>'));
    expect(body).toContain('value="diesel" aria-pressed="true"');
  });

  it("with the proposed fields: each station's address, and its name links its own page", async () => {
    const { body } = await call(PATH, PERSON, { listFuelOptions: () => ok(withAddedFields("listFuelOptions", recorded())) });
    expect(all(body, 'span.pcard__addr span[translate="no"]').map(text)).toContain("Beispielweg 1, 50000 Beispielstadt");
    expect(all(body, "a.fuelst__page").map((a) => a.attrs["href"])).toContain("/de/fuel/beispiel-beispielstadt-beispielweg-1-a0b1c2d3e4");
  });
});

describe("the route", () => {
  it("answers from the API alone, with the site cache, the place deadline and the site door", () => {
    const src = readFileSync(new URL("../src/pages/fragment/place-fuel.ts", import.meta.url), "utf8");
    expect(src).toMatch(/return placeFuelApiRoute\(request, \{ cache: siteApiCache\(env\.apiUrl\), timeoutMs: env\.placeTimeoutMs, refreshUrl: refreshTarget\(env\.apiUrl\), agsOf: \(slug\) => keyOfTown\(sitemapApiCache\(env\.apiUrl\), slug, env\.placeTimeoutMs\) \}\);/u);
    expect(src).not.toContain("placeFuelRoute(");
  });
});

describe("the fuel fragment from the API: never for a crawler", () => {
  const cases: [string, Record<string, string>, string?][] = [
    ["Googlebot", { ...PERSON, "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }],
    ["GPTBot", { ...PERSON, "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" }],
    ["ClaudeBot", { ...PERSON, "user-agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0)" }],
    ["an automation agent", { ...PERSON, "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0 Safari/537.36" }],
    ["no browser identity", { ...PERSON, "user-agent": "" }],
    ["a prefetch", { ...PERSON, "sec-purpose": "prefetch" }],
    ["a prerender", { ...PERSON, "sec-purpose": "prefetch;prerender" }],
    ["a navigation", { ...PERSON, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }],
    ["another origin", { ...PERSON, "sec-fetch-site": "cross-site" }],
    ["no Fetch Metadata", { "user-agent": PERSON["user-agent"] }],
    ["a HEAD", PERSON, "HEAD"],
  ];
  it.each(cases)("%s: zero API calls, the sentence alone, the private headers", async (_name, headers, method) => {
    const { m, res, body } = await call(PATH, headers, {}, method ?? "GET");
    expect(m.calls).toEqual([]);
    expect(res.status).toBe(200);
    expectPrivate(res);
    expect(body).toBe(placeFuelRefused("de"));
    expect(leaks(body)).toEqual([]);
  });

  it("the fuel index's place reads no fuel and nothing for a crawler; a person's IP cell names its Gemeinde's page", async () => {
    const geo: GeoIp = { lookup: () => ({ country: "DE", lat: 50.94, lon: 6.96 }) } as unknown as GeoIp;
    const loc = (slug: string | null) => () => {
      const s = snapshotOf<{ data: { gemeinde: Record<string, unknown> } }>("describeLocation");
      if (s === undefined) throw new Error("no recorded describeLocation");
      s.data.gemeinde = { ...s.data.gemeinde, slug };
      return ok(s);
    };
    const crawler = setup({ describeLocation: loc("koeln") });
    const h = (ua: string) => new Headers({ "user-agent": ua, "x-forwarded-for": "203.0.113.9" });
    expect(await fuelHereFromApi(h("Mozilla/5.0 (compatible; Googlebot/2.1)"), "de", { cache: crawler.cache, timeoutMs: 2_000, geoipFile: undefined, geo })).toBeNull();
    expect(crawler.m.calls).toEqual([]);
    const person = setup({ describeLocation: loc("koeln") });
    expect(await fuelHereFromApi(h(PERSON["user-agent"]), "de", { cache: person.cache, timeoutMs: 2_000, geoipFile: undefined, geo })).toEqual({ label: "Köln", slug: "koeln" });
    expect(person.m.calls.map((c) => c.operationId)).toEqual(["describeLocation"]);
    // the IP cell is the visitor's own point: read again on the next view and never kept, though a page's own point is
    expect(await fuelHereFromApi(h(PERSON["user-agent"]), "de", { cache: person.cache, timeoutMs: 2_000, geoipFile: undefined, geo })).toEqual({ label: "Köln", slug: "koeln" });
    expect(person.m.calls.map((c) => c.operationId)).toEqual(["describeLocation", "describeLocation"]);
    expect(person.cache.stats().entries).toBe(0);
    const none = setup({ describeLocation: loc(null) });
    expect(await fuelHereFromApi(h(PERSON["user-agent"]), "de", { cache: none.cache, timeoutMs: 2_000, geoipFile: undefined, geo })).toBeNull();
  });

  it("no Tankerkönig datum or line in any crawler-visible output, in any language", () => {
    const outputs: [string, string][] = [
      ["robots.txt", robotsTxt()],
      ["llms.txt", [...familyLines(false), ...notForCrawlersLines(), ...assistantLines()].join("\n")],
      ["llms-full.txt", familyLines(true).join("\n")],
    ];
    for (const lang of LANGS) {
      outputs.push([`${lang} refused`, placeFuelRefused(lang)]);
      outputs.push([`${lang} board`, fuelBoardSectionHtml(lang, null)]);
      outputs.push([`${lang} here`, fuelHereHtml(lang, { label: "Köln", slug: "koeln" })]);
      outputs.push([`${lang} no here`, fuelHereHtml(lang, null)]);
      outputs.push([`${lang} cities`, fuelCitiesHtml(lang, () => true)]);
    }
    for (const [name, text] of outputs) expect(DATA.filter((d) => text.includes(d)), name).toEqual([]);
    for (const [name, text] of outputs.filter(([n]) => !n.includes(".txt"))) expect(leaks(text), name).toEqual([]);
  });
});

describe("the fuel card's words in every language", () => {
  const card = async (lang: Lang): Promise<string> => {
    const { cache } = setup({ listFuelOptions: () => ok(withAddedFields("listFuelOptions", recorded())) });
    const f = await readPlaceFuel(cache, lang, "50.93333,6.95000");
    if (f === null) throw new Error("no read");
    return renderPlaceFuel(lang, f, null, NOW);
  };

  it("every pack holds German's keys, each filled, none empty (a counted word is one key, its forms held by blocks-copy-13)", () => {
    const counted = (v: unknown): boolean => typeof v === "object" && v !== null && "other" in v;
    const keys = (o: object, p = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === "object" && v !== null && !counted(v) ? keys(v as object, `${p}${k}.`) : [`${p}${k}`]));
    const de = keys(BLOCKS_COPY.de.fuel).sort();
    for (const lang of LANGS) {
      expect(keys(BLOCKS_COPY[lang].fuel).sort(), lang).toEqual(de);
      for (const k of de) {
        const v = k.split(".").reduce<unknown>((o, x) => (o as Record<string, unknown>)[x], BLOCKS_COPY[lang].fuel);
        const text = counted(v) ? (v as { other: string }).other : v;
        expect(typeof text === "string" && text.trim() !== "", `${lang} ${k}`).toBe(true);
      }
    }
  });

  it.each([...LANGS])("%s: a whole card, every hole filled, the line and the note verbatim", async (lang) => {
    const html = await card(lang);
    expect(html).not.toMatch(/\{\w+\}/u);
    expect(html).toContain(TANKERKOENIG_CREDIT);
    expect(html).toContain(MTSK_NOTE);
    expect(html).toContain(BLOCKS_COPY[lang].fuel.grades.e5);
  });

  it("the golden: de and en", async () => {
    const lines = await Promise.all((["de", "en"] as const).map(async (lang) => `${lang}\t${await card(lang)}`));
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__golden__/place-fuel-13.tsv");
  });
});

describe("the fuel card's answers that do not hold, and its edge rows (SYNTHETIC rows on the recorded frame)", () => {
  const rows = () => recorded().data;
  const cardOf = async (data: unknown, extra: Partial<Fuel> = {}): Promise<string> => {
    const { cache } = setup({ listFuelOptions: () => ok({ ...recorded(), ...extra, data }) });
    const f = await readPlaceFuel(cache, "de", "50.93333,6.95000");
    if (f === null) throw new Error("no read");
    return renderPlaceFuel("de", f, null, NOW);
  };

  it("the outer ring lies within the ruling's bound; the inner ring empty and the outer one failing is no read", async () => {
    expect(FUEL_OUTER_RADIUS_M).toBeLessThanOrEqual(FUEL_MAX_RADIUS_M);
    const { cache } = setup({ listFuelOptions: (u) => (u.searchParams.get("radius_m") === "5000" ? ok({ ...recorded(), data: [] }) : problem(503, "unavailable")) });
    expect(await readPlaceFuel(cache, "de", "50.93333,6.95000")).toBeNull();
  });

  it("an answer whose list is no list, or with a row or a price of another shape, is the error sentence, never a partial card", async () => {
    expect(await cardOf({})).toBe(placeFuelError("de"));
    expect(await cardOf([...rows(), { id: 5 }])).toBe(placeFuelError("de"));
    const bad = rows();
    bad[0] = { ...bad[0], prices: [{ fuel: "diesel", priceEur: "1.7", reportedAt: "2026-12-01T03:26:24Z" }] };
    expect(await cardOf(bad)).toBe(placeFuelError("de"));
    bad[0] = { ...bad[0], prices: [{ fuel: "diesel", priceEur: 1.7, reportedAt: "gestern" }] };
    expect(await cardOf(bad)).toBe(placeFuelError("de"));
  });

  it("a closed station says so, with no price and never the cheapest; a grade a station does not sell is said, not blank", async () => {
    const r: Record<string, unknown>[] = rows().map((x) => ({ ...x, prices: (x["prices"] as Record<string, unknown>[]).map((p) => ({ ...p, current: true })) }));
    r[0] = { ...r[0], openingState: "closed", prices: [{ fuel: "diesel", priceEur: 0.999, reportedAt: "2026-12-01T03:26:24Z", current: true }] };
    r[1] = { ...r[1], prices: (r[1]!["prices"] as Record<string, unknown>[]).filter((p) => p["fuel"] !== "e5") };
    const html = await cardOf(r);
    // the recorded third station has no price at all: its own line
    expect(all(html, ".pcard__fuelstate").map((e) => text(e))).toEqual([BLOCKS_COPY.de.fuel.closed, BLOCKS_COPY.de.fuel.noPrice]);
    expect(html).not.toContain("0,99");
    expect(all(html, ".visually-hidden").map((e) => text(e))).toContain(BLOCKS_COPY.de.fuel.noGrade);
  });

  it("OpenStreetMap's stations without a price: only rows with a distance, and only under the OSM line; no line, no list", async () => {
    const osm = [null, { name: "Ohne Entfernung" }, { name: null, brand: "Beispiel", address: { street: "Musterweg", number: "1", postcode: "50667", place: "Köln" }, distanceM: 900 }];
    const html = await cardOf(rows(), { osmWithoutPrice: osm });
    expect(all(html, ".pcard__osm li").map((e) => text(e))).toEqual([expect.stringMatching(/^Tankstelle, Beispiel Musterweg 1, 50667 Köln · /u)]);
    const noLine = await cardOf(rows(), { osmWithoutPrice: osm, meta: { ...recorded().meta, attribution: recorded().meta.attribution.filter((a) => a["family"] !== "osm") } });
    expect(first(noLine, ".pcard__osm")).toBeNull();
  });

  it("a place's point: a slug of another shape asks nothing; an overview without a point is not read (a 503, never a 404)", async () => {
    const { m, cache } = setup({ getPlaceOverview: () => ok({ ...snapshotOf<Record<string, unknown>>("getPlaceOverview"), data: { place: { location: null } } }) });
    expect(await placePointOf(cache, "de", "../koeln")).toBeNull();
    expect(m.calls).toEqual([]);
    expect(await placePointOf(cache, "de", "koeln")).toBeUndefined();
  });

  it("the fuel index's place: a Gemeinde outside, or no answer, names none", async () => {
    const geo: GeoIp = { lookup: () => ({ country: "DE", lat: 50.94, lon: 6.96 }) } as unknown as GeoIp;
    const h = new Headers({ "user-agent": PERSON["user-agent"], "x-forwarded-for": "203.0.113.9" });
    const outside = setup({ describeLocation: () => {
      const s = snapshotOf<{ data: { gemeinde: Record<string, unknown> } }>("describeLocation")!;
      s.data.gemeinde = { ...s.data.gemeinde, slug: "koeln", inside: false };
      return ok(s);
    } });
    expect(await fuelHereFromApi(h, "de", { cache: outside.cache, timeoutMs: 2_000, geoipFile: undefined, geo })).toBeNull();
    const down = setup({ describeLocation: () => problem(503, "unavailable") });
    expect(await fuelHereFromApi(h, "de", { cache: down.cache, timeoutMs: 2_000, geoipFile: undefined, geo })).toBeNull();
  });
});
