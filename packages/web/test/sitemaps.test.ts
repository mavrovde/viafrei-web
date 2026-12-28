/**
 * THE SITEMAP RULE (#715, 2.1.13; #49; `src/site/sitemaps.ts`): the sitemaps are in de and en only (#49, owner
 * 2026-11-25) — the pages and motorway files with their alternates in every live language, the place, exit and
 * station files address and lastmod only (2.4.2) — the large lists split per language under an index without
 * changing the URL total of a language, large towns first, an honest lastmod or none, robots.txt naming every
 * sitemap and no other, and the corpus crawlers still kept off the fuel pages.
 */
import { describe, expect, it } from "vitest";
import type { APIContext } from "astro";
import { all, text as nodeText } from "@viafrei/design/testing";
import { robotsTxt, CORPUS_CRAWLERS, CORPUS_DISALLOW } from "../src/site/discovery.js";
import { lastmodOf } from "../src/site/lastmod.js";
import { LIVE_LANGS, PAGES, pathFor, type Lang } from "../src/site/pages.js";
import { ALL_SITEMAPS, SITEMAP_LANGS, SITEMAP_PART_KINDS, partedSitemap, exitsSitemap, indexFiles, isSitemapLang, roadsLangXml, statesLangXml, roadsSitemap, stationsSitemap, statesSitemap, motorwaysLangXml, motorwaysSitemap, placeIndexFiles, placesLangXml, placesSitemap, sitemapIndexXml } from "../src/site/sitemaps.js";
import { sitemapXml } from "../src/pages/sitemap.xml.js";
import { GET as placesRoute } from "../src/pages/sitemap-places-[lang].xml.js";
import { GET as motorwaysRoute } from "../src/pages/sitemap-motorways-[lang].xml.js";
import { GET as exitsRoute } from "../src/pages/sitemap-exits-[lang].xml.js";
import { GET as stationsRoute } from "../src/pages/sitemap-stations-[lang].xml.js";
import { GET as roadsRoute } from "../src/pages/sitemap-roads-[lang].xml.js";
import { GET as statesRoute } from "../src/pages/sitemap-states-[lang].xml.js";

const locs = (xml: string): string[] => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
const SLUGS = ["berlin", "hamburg", "muenchen", "koeln"];
const ROADS = ["A1", "A2", "A7", "A10", "A100"];
/** The language of a site address: its first path segment, or de for a German legal page without one. */
const langOfLoc = (u: string): string => /^https:\/\/viafrei\.de\/([a-z]{2})(?:[/?#]|$)/.exec(u)?.[1] ?? "de";

describe("the sitemap rule", () => {
  it("#49: the sitemap languages are de and en, nothing else", () => {
    expect([...SITEMAP_LANGS]).toEqual(["de", "en"]);
    for (const l of LIVE_LANGS) expect(isSitemapLang(l), l).toBe(l === "de" || l === "en");
  });
  it("no language is left out of the alternates: every entry of the pages and motorway files carries every alternate and x-default, the privacy notice the two it is written in", () => {
    for (const xml of [sitemapXml(), ...SITEMAP_LANGS.map((l) => motorwaysLangXml(l, ROADS))]) {
      const urls = xml.split("<url>").slice(1);
      expect(urls.length).toBeGreaterThan(0);
      for (const u of urls) {
        const has = u.includes("/datenschutz</loc>") ? ["de", "en"] : LIVE_LANGS;
        expect([...u.matchAll(/hreflang="([a-z]{2})"/gu)].map((m) => m[1])).toEqual([...has]);
        expect(u).toContain('hreflang="x-default"');
      }
    }
  });
  it("the split changes no URL of a language: one file per sitemap language holds its URLs; /sitemap.xml is the map in de and en", () => {
    const places = SITEMAP_LANGS.flatMap((l) => locs(placesLangXml(l, SLUGS)));
    expect(places).toHaveLength(SLUGS.length * SITEMAP_LANGS.length);
    expect(new Set(places).size).toBe(places.length);
    for (const l of SITEMAP_LANGS) for (const u of locs(motorwaysLangXml(l, ROADS))) expect(u.startsWith(`https://viafrei.de${pathFor("motorways", l)}/`), u).toBe(true);
    expect(SITEMAP_LANGS.flatMap((l) => locs(motorwaysLangXml(l, ROADS)))).toHaveLength(ROADS.length * SITEMAP_LANGS.length);
    expect(locs(sitemapXml())).toHaveLength((PAGES.length - 1) * SITEMAP_LANGS.length);
  });
  it("#49: every <loc> of /sitemap.xml is a de or an en address", () => {
    const found = locs(sitemapXml());
    for (const u of found) expect(["de", "en"], u).toContain(langOfLoc(u));
    expect(found.filter((u) => langOfLoc(u) === "en")).toHaveLength(PAGES.length - 1);
  });
  it("large towns first and motorways in natural order: the order handed in is the order listed", () => {
    expect(locs(placesLangXml("de", SLUGS))).toEqual(SLUGS.map((s) => `https://viafrei.de/de/place/${s}`));
    expect(locs(motorwaysLangXml("en", ROADS))).toEqual(ROADS.map((r) => `https://viafrei.de/en/autobahn/${r.toLowerCase()}`));
  });
  it("lastmod is an honest day or none (viafrei-web#358): the pages file's from the content map, the stations' and roads' from their lists", () => {
    // the API gives no day a place, a motorway, an exit or a Land page changed: a day made up would be today's on every day
    for (const l of SITEMAP_LANGS) for (const xml of [placesLangXml(l, SLUGS), motorwaysLangXml(l, ROADS), statesLangXml(l, [{ slug: "bayern" }])]) expect(all(xml, "lastmod")).toEqual([]);
    const files = indexFiles("2026-11-01", "2026-11-02");
    const dayOf = (pathOf: (l: Lang) => string): (string | null | undefined)[] => SITEMAP_LANGS.map((l) => files.find((f) => f.path === pathOf(l))?.lastmod);
    expect([placesSitemap, motorwaysSitemap, exitsSitemap, statesSitemap].flatMap((p) => dayOf(p))).toEqual(Array.from({ length: 4 * SITEMAP_LANGS.length }, () => null));
    expect([...dayOf(stationsSitemap), ...dayOf(roadsSitemap)]).toEqual([...SITEMAP_LANGS.map(() => "2026-11-01"), ...SITEMAP_LANGS.map(() => "2026-11-02")]);
    expect(placeIndexFiles().map((f) => f.lastmod)).toEqual(SITEMAP_LANGS.map(() => null));
    // a list that was not read dates nothing
    expect(indexFiles().slice(1).map((f) => f.lastmod)).toEqual(files.slice(1).map(() => null));
    const pageDays = PAGES.filter((p) => p.id !== "404").flatMap((p) => SITEMAP_LANGS.map((l) => lastmodOf(p.id, l)!)).sort();
    expect(files[0]).toEqual({ path: "/sitemap.xml", lastmod: pageDays.at(-1) });
  });
  it("the index names the pages file and every de and en file; /sitemap-places.xml names the two place files", () => {
    const idx = sitemapIndexXml(indexFiles());
    expect(all(idx, "sitemapindex").length).toBeGreaterThan(0);
    expect(locs(idx)).toEqual(["/sitemap.xml", ...SITEMAP_LANGS.map(placesSitemap), ...SITEMAP_LANGS.map(motorwaysSitemap), ...SITEMAP_LANGS.map(exitsSitemap), ...SITEMAP_LANGS.map(stationsSitemap), ...SITEMAP_LANGS.map(roadsSitemap), ...SITEMAP_LANGS.map(statesSitemap)].map((p) => `https://viafrei.de${p}`));
    expect(locs(sitemapIndexXml(placeIndexFiles()))).toEqual(SITEMAP_LANGS.map((l) => `https://viafrei.de${placesSitemap(l)}`));
  });
  it("#49: robots.txt and every index declare de and en sitemaps only — 21 sitemaps since the fuel indexes (owner ruling 2026-12-21, supersedes #1167 S1), 19 with the charging and stop indexes, 15 before, 136 before #49", () => {
    const txt = robotsTxt();
    const lines = txt.split("\n").filter((l) => l.startsWith("Sitemap: ")).map((l) => l.slice("Sitemap: ".length));
    const indexed = [...locs(sitemapIndexXml(indexFiles("2026-11-01", "2026-11-01"))), ...locs(sitemapIndexXml(placeIndexFiles()))];
    for (const u of [...lines, ...indexed]) {
      // the parted kinds are declared by their kind index alone; an index of the site never names a kind index (no nesting);
      // fuel is one of them since the owner ruling 2026-12-21 (supersedes #1167 S1)
      if (/charging|fuel|stops/.test(u)) expect(SITEMAP_PART_KINDS.flatMap((k) => SITEMAP_LANGS.map((l) => `https://viafrei.de${partedSitemap(k, l)}`)), u).toContain(u);
      const per = /-([a-z]{2})(?:-\d+)?\.xml$/.exec(u);
      if (per !== null) expect(["de", "en"], u).toContain(per[1]);
    }
    for (const l of LIVE_LANGS.filter((x) => !isSitemapLang(x))) expect(txt, l).not.toMatch(new RegExp(`-${l}(?:-\\d+)?\\.xml$`, "m"));
    expect(lines).toHaveLength(3 + 9 * SITEMAP_LANGS.length);
    expect(lines).toHaveLength(21);
  });
  it("#49: a per-language sitemap of any other language answers 404, before the digest is asked", async () => {
    const ctx = (lang: string): APIContext => ({ params: { lang } }) as unknown as APIContext;
    for (const route of [placesRoute, motorwaysRoute, exitsRoute, stationsRoute, roadsRoute, statesRoute]) {
      for (const l of LIVE_LANGS.filter((x): x is Lang => !isSitemapLang(x))) expect(((await route(ctx(l))) as Response).status, l).toBe(404);
      expect(((await route(ctx("xx"))) as Response).status).toBe(404);
    }
  });
  it("robots.txt names every sitemap, and the corpus crawlers are kept off the fuel pages — not off the place pages (#1065) or the motorway pages", () => {
    const txt = robotsTxt();
    for (const s of ALL_SITEMAPS) expect(txt).toMatch(new RegExp(`^Sitemap: https://viafrei\\.de${s.replace(/\./g, "\\.")}$`, "m"));
    expect(ALL_SITEMAPS).toHaveLength(21);
    // #1065: robots.txt is the source of truth of the sitemap list: 47 lines, 69 since #1025's 22 exit files, 91 since #1041's 22 station files, 113 since #1027's 22 road files, 135 since #1074's 22 Land files, 137 since #1076's two station indexes, 136 since #1167 dropped the fuel index (S1), 15 since #49 (de and en only, no charging index), 19 since the owner's order of 2026-12-21 (the charging and stop indexes in de and en), 21 since the owner ruling 2026-12-21 (supersedes #1167 S1: the fuel indexes in de and en)
    expect(txt.split("\n").filter((l) => l.startsWith("Sitemap: "))).toHaveLength(21);
    for (const l of LIVE_LANGS) {
      expect(CORPUS_DISALLOW).toContain(pathFor("fuel", l));
      expect(CORPUS_DISALLOW.some((d) => `/${l}/place/koeln`.startsWith(d)), l).toBe(false);
      expect(CORPUS_DISALLOW.some((d) => `${pathFor("motorways", l)}/a7`.startsWith(d))).toBe(false);
    }
    for (const c of CORPUS_CRAWLERS) expect(txt.split(`User-agent: ${c}\n`)[1]!.split("\n\n")[0]).not.toContain("/place/");
  });
  it("#1027: the road file lists each road's page in its language with the digest's day, a Land's road under its Land", () => {
    const xml = roadsLangXml("en", [{ id: "b51", day: "2026-11-01" }, { id: "nw/l249", day: "2026-11-02" }]);
    expect(locs(xml)).toEqual(["https://viafrei.de/en/road/b51", "https://viafrei.de/en/road/nw/l249"]);
    expect(all(xml, "lastmod").map(nodeText)).toEqual(["2026-11-01", "2026-11-02"]);
    expect(roadsSitemap("de")).toBe("/sitemap-roads-de.xml");
  });
});
