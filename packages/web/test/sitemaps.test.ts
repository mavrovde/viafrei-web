/**
 * THE SITEMAP RULE (#715, 2.1.13; viafrei-web#358; `src/site/sitemaps.ts`): the sitemaps are in every language, address
 * and lastmod only, the large lists split per language under an index without changing the URL total of a language,
 * large towns first, an honest lastmod or none, robots.txt naming every
 * sitemap and no other, and the corpus crawlers still kept off the fuel pages.
 */
import { describe, expect, it } from "vitest";
import type { APIContext } from "astro";
import { all, text as nodeText } from "@viafrei/design/testing";
import { robotsTxt, CORPUS_CRAWLERS, CORPUS_DISALLOW } from "../src/site/discovery.js";
import { lastmodOf } from "../src/site/lastmod.js";
import { LIVE_LANGS, PAGES, pathFor, type Lang } from "../src/site/pages.js";
import { townEnergySitemap, ALL_SITEMAPS, SITEMAP_LANGS, exitsLangXml, exitsSitemap, fuelSitemap, indexFiles, SITEMAP_MAX_URLS, urlset, roadsLangXml, stationsLangXml, urlsetIn, statesLangXml, roadsSitemap, stationsSitemap, statesSitemap, motorwaysLangXml, motorwaysSitemap, placeIndexFiles, placesLangXml, placesSitemap, sitemapIndexXml } from "../src/site/sitemaps.js";
import { isCopy } from "../src/i18n/original.js";
import { sitemapXml } from "../src/pages/sitemap.xml.js";
import { GET as placesRoute } from "../src/pages/sitemap-places-[lang].xml.js";
import { GET as motorwaysRoute } from "../src/pages/sitemap-motorways-[lang].xml.js";
import { GET as exitsRoute } from "../src/pages/sitemap-exits-[lang].xml.js";
import { GET as fuelRoute } from "../src/pages/sitemap-fuel-[lang].xml.js";
import { GET as stationsRoute } from "../src/pages/sitemap-stations-[lang].xml.js";
import { GET as roadsRoute } from "../src/pages/sitemap-roads-[lang].xml.js";
import { GET as statesRoute } from "../src/pages/sitemap-states-[lang].xml.js";

const locs = (xml: string): string[] => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
const SLUGS = ["berlin", "hamburg", "muenchen", "koeln"];
const ROADS = ["A1", "A2", "A7", "A10", "A100"];
describe("the sitemap rule", () => {
  it("the sitemap languages are the live ones, all of them", () => {
    expect([...SITEMAP_LANGS]).toEqual([...LIVE_LANGS]);
  });
  it("no file names a page's other languages: hreflang stands in the head of the page and nowhere else", () => {
    const states = [{ slug: "bayern" }];
    for (const xml of [sitemapXml(), ...LIVE_LANGS.flatMap((l) => [motorwaysLangXml(l, ROADS), placesLangXml(l, SLUGS), statesLangXml(l, states)])]) expect(xml).not.toMatch(/hreflang|xhtml/u);
  });
  it("a list written once in German is, in another language, the file that language's own addresses make", () => {
    const day = "2026-11-01";
    const written: readonly ((l: Lang) => string)[] = [
      (l) => placesLangXml(l, [...SLUGS, "de"]),
      (l) => motorwaysLangXml(l, ROADS),
      (l) => exitsLangXml(l, [{ road: "A1", slug: "exit-1-hamburg-horn" }]),
      (l) => stationsLangXml(l, [{ slug: "de-haan", day }]),
      (l) => roadsLangXml(l, [{ id: "b51", day }, { id: "nw/l249", day: null }]),
      (l) => statesLangXml(l, [{ slug: "bayern" }]),
    ];
    for (const of of written) for (const l of LIVE_LANGS) expect(urlsetIn(l, of("de"))).toBe(of(l));
  });
  it("the split changes no URL of a language: one file per sitemap language holds its URLs; /sitemap.xml is the map", () => {
    const places = SITEMAP_LANGS.flatMap((l) => locs(placesLangXml(l, SLUGS)));
    expect(places).toHaveLength(SLUGS.length * SITEMAP_LANGS.length);
    expect(new Set(places).size).toBe(places.length);
    for (const l of SITEMAP_LANGS) for (const u of locs(motorwaysLangXml(l, ROADS))) expect(u.startsWith(`https://viafrei.de${pathFor("motorways", l)}/`), u).toBe(true);
    expect(SITEMAP_LANGS.flatMap((l) => locs(motorwaysLangXml(l, ROADS)))).toHaveLength(ROADS.length * SITEMAP_LANGS.length);
    expect(locs(sitemapXml())).toHaveLength(PAGES.filter((p) => p.id !== "404").flatMap((p) => LIVE_LANGS.filter((l) => !isCopy(p.id, l))).length);
  });
  it("large towns first and motorways in natural order: the order handed in is the order listed", () => {
    expect(locs(placesLangXml("de", SLUGS))).toEqual(SLUGS.map((s) => `https://viafrei.de/de/place/${s}`));
    expect(locs(motorwaysLangXml("en", ROADS))).toEqual(ROADS.map((r) => `https://viafrei.de/en/autobahn/${r.toLowerCase()}`));
  });
  it("lastmod is an honest day or none (viafrei-web#358): the pages file's from the content map, the stations', roads' and filling stations' from their lists", () => {
    // the API gives no day a place, a motorway, an exit or a Land page changed: a day made up would be today's on every day
    for (const l of SITEMAP_LANGS) for (const xml of [placesLangXml(l, SLUGS), motorwaysLangXml(l, ROADS), statesLangXml(l, [{ slug: "bayern" }])]) expect(all(xml, "lastmod")).toEqual([]);
    const files = indexFiles({ stations: "2026-11-01", roads: "2026-11-02", fuel: "2026-11-03" });
    const dayOf = (pathOf: (l: Lang) => string): (string | null | undefined)[] => SITEMAP_LANGS.map((l) => files.find((f) => f.path === pathOf(l))?.lastmod);
    expect([placesSitemap, motorwaysSitemap, exitsSitemap, statesSitemap].flatMap((p) => dayOf(p))).toEqual(Array.from({ length: 4 * SITEMAP_LANGS.length }, () => null));
    expect([...dayOf(stationsSitemap), ...dayOf(roadsSitemap), ...dayOf(fuelSitemap)]).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"].flatMap((d) => SITEMAP_LANGS.map(() => d)));
    expect(placeIndexFiles().map((f) => f.lastmod)).toEqual(SITEMAP_LANGS.map(() => null));
    // a list that was not read dates nothing
    expect(indexFiles().slice(1).map((f) => f.lastmod)).toEqual(files.slice(1).map(() => null));
    const pageDays = PAGES.filter((p) => p.id !== "404").flatMap((p) => SITEMAP_LANGS.map((l) => lastmodOf(p.id, l)!)).sort();
    expect(files[0]).toEqual({ path: "/sitemap.xml", lastmod: pageDays.at(-1) });
  });
  it("a file holds as many addresses as the protocol allows, never more, and never a part of a longer list", () => {
    expect(urlset(new Array<string>(SITEMAP_MAX_URLS).fill("<url/>")).split("<url/>")).toHaveLength(SITEMAP_MAX_URLS + 1);
    expect(() => urlset(new Array<string>(SITEMAP_MAX_URLS + 1).fill("<url/>"))).toThrow(RangeError);
  });
  it("the index names the pages file and every language's file; /sitemap-places.xml names the place files", () => {
    const idx = sitemapIndexXml(indexFiles());
    expect(all(idx, "sitemapindex").length).toBeGreaterThan(0);
    expect(locs(idx)).toEqual(["/sitemap.xml", ...SITEMAP_LANGS.map(placesSitemap), ...SITEMAP_LANGS.map(motorwaysSitemap), ...SITEMAP_LANGS.map(exitsSitemap), ...SITEMAP_LANGS.map(stationsSitemap), ...SITEMAP_LANGS.map(roadsSitemap), ...SITEMAP_LANGS.map(fuelSitemap), ...SITEMAP_LANGS.map(statesSitemap), ...(["fuel", "charging"] as const).flatMap((k) => SITEMAP_LANGS.map((l) => townEnergySitemap(k, l)))].map((p) => `https://viafrei.de${p}`));
    expect(locs(sitemapIndexXml(placeIndexFiles()))).toEqual(SITEMAP_LANGS.map((l) => `https://viafrei.de${placesSitemap(l)}`));
  });
  it("robots.txt names nine files a language and three of the whole site", () => {
    expect(robotsTxt().split("\n").filter((l) => l.startsWith("Sitemap: "))).toHaveLength(3 + 9 * LIVE_LANGS.length);
  });
  it("a sitemap of what is no language of the site answers 404, before the API is asked", async () => {
    const ctx = (lang?: string): APIContext => ({ params: { lang } }) as unknown as APIContext;
    for (const route of [placesRoute, motorwaysRoute, exitsRoute, stationsRoute, roadsRoute, statesRoute, fuelRoute]) for (const l of ["xx", undefined]) expect(((await route(ctx(l))) as Response).status).toBe(404);
  });
  it("robots.txt names every sitemap, and the corpus crawlers are kept off the fuel pages, a town's too — not off the place pages (#1065) or the motorway pages", () => {
    const txt = robotsTxt();
    for (const s of ALL_SITEMAPS) expect(txt).toMatch(new RegExp(`^Sitemap: https://viafrei\\.de${s.replace(/\./g, "\\.")}$`, "m"));
    expect(txt.split("\n").filter((l) => l.startsWith("Sitemap: "))).toHaveLength(ALL_SITEMAPS.length);
    for (const l of LIVE_LANGS) {
      expect(CORPUS_DISALLOW).toContain(pathFor("fuel", l));
      expect(CORPUS_DISALLOW.some((d) => `/${l}/place/koeln`.startsWith(d)), l).toBe(false);
      expect(CORPUS_DISALLOW.some((d) => `${pathFor("motorways", l)}/a7`.startsWith(d))).toBe(false);
    }
    for (const c of CORPUS_CRAWLERS) expect(txt.split(`User-agent: ${c}\n`)[1]!.split("\n\n")[0]!.split("\n").filter((l) => l.includes("/place/"))).toEqual(["Disallow: /*/place/*/fuel"]);
  });
  it("#1027: the road file lists each road's page in its language with the digest's day, a Land's road under its Land", () => {
    const xml = roadsLangXml("en", [{ id: "b51", day: "2026-11-01" }, { id: "nw/l249", day: "2026-11-02" }]);
    expect(locs(xml)).toEqual(["https://viafrei.de/en/road/b51", "https://viafrei.de/en/road/nw/l249"]);
    expect(all(xml, "lastmod").map(nodeText)).toEqual(["2026-11-01", "2026-11-02"]);
    expect(roadsSitemap("de")).toBe("/sitemap-roads-de.xml");
  });
});
