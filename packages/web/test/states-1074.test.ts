/**
 * #1074: the Land pages in the shell — the table is the ingest's (held equal, slug, ISO code and English name, in AGS
 * order), another spelling of a Land is a 301 to its slug and costs no fetch, anything else the 404 page, a digest that
 * does not answer a 503; the head names the Land in every language; the sitemap's list is refused whole unless it is exactly the sixteen; each Land file entry carries
 * its alternates; and the page's own graph carries no fuel and no figure (data-steward MF1). Every fetch is a stub.
 *
 * Mutants (2026-11-03, each alone, this file run, restored, `cmp` clean):
 * *  - `fetchStateList` taking a long list (`out.length !== 16 ||` removed: seventeen lines, one Land twice) → "the list is refused whole" red;
 *  - a respelling fetched as the page (`a.kind === "respell"` branch removed) → "another spelling is a 301" red;
 *  - the Land files without alternates (`urlEntry` → `plainEntry` in `statesLangXml`) → "sixteen entries, each with its
 *    alternates" red;
 *  - a Land's English name altered in `site/states.ts` → "the table is the ingest's" red.
 */
import { describe, expect, it } from "vitest";
import { stateHead } from "../src/blocks/heads.js";
import { landName, landPath, LANDS, stateCodeOf } from "../src/shared/lands.js";
import { STATES, isStateSlug, stateAddress, statePath } from "../src/site/states.js";
import { statesLangXml } from "../src/site/sitemaps.js";
import { stateJsonLd } from "../src/site/structured-data.js";
import { LIVE_LANGS, pathFor } from "../src/site/pages.js";
import { appReference, type AppAny } from "./app-reference.js";
const { LAENDER, LAND_SLUGS, landIndexPath, landPagePath } = await appReference(import.meta.url, "ingest:domain/places/laender.js");
const { stateListOf } = await appReference(import.meta.url, "digest:src/analysis/state-page.js");
type StateRead = AppAny;

const AT = new Date("2026-11-03T10:00:00Z");
const TICK = new Date(AT.getTime() - 120_000);
const READ: StateRead = {
  at: AT,
  tick: TICK,
  rows: [{ source: "autobahn", road: "A9", kind: "closure", ext_id: "c1", title: "A9 | AS Beispiel-Nord", subtitle: "Beispielstadt -> Musterstadt", abnormal_traffic_type: null, delay_s: null, site_extents: null, starts_at: null, lat: 48.2, lon: 11.6, land: "09" }],
  cities: [{ ags: "09162000", name: "München" }],
};


describe("the table is the ingest's", () => {
  it("the table is the ingest's: slug, ISO code and English name, in AGS order", () => {
    expect(STATES.map((s) => [s.slug, s.iso, s.nameEn])).toEqual(LAENDER.map((l) => [l.slug, l.iso, l.nameEn]));
    expect(STATES.map((s) => s.slug)).toEqual([...LAND_SLUGS]);
  });
  it("the addresses are the ingest's: one page per Land and the index, in every language", () => {
    for (const l of LIVE_LANGS) {
      for (const s of LAND_SLUGS) expect(statePath(l, s)).toBe(landPagePath(l, s));
      expect(pathFor("states", l)).toBe(landIndexPath(l));
    }
  });
});

describe("what an address names", () => {
  it("the slug is the page; another spelling is a 301 to it; anything else no Land", () => {
    for (const s of LAND_SLUGS) expect(stateAddress(s)).toEqual({ kind: "slug", slug: s });
    const respell: Record<string, string> = {
      Bayern: "bayern",
      BY: "bayern",
      by: "bayern",
      "de-by": "bayern",
      bavaria: "bayern",
      "Th%C3%BCringen": "thueringen",
      thuringen: "thueringen",
      "baden-wurttemberg": "baden-wuerttemberg",
      "Baden-W%C3%BCrttemberg": "baden-wuerttemberg",
      "north-rhine-westphalia": "nordrhein-westfalen",
      nw: "nordrhein-westfalen",
      "lower-saxony": "niedersachsen",
      Hamburg: "hamburg",
    };
    for (const [raw, slug] of Object.entries(respell)) expect(stateAddress(raw), raw).toEqual({ kind: "respell", slug });
    for (const raw of ["", "nrw", "deutschland", "bayern-nord", "%E0%A4%A", "a".repeat(61), "constructor", "__proto__", "09"]) expect(stateAddress(raw), raw).toEqual({ kind: "none" });
    expect(isStateSlug("Bayern")).toBe(false);
  });



});

describe("the page's head", () => {
  it("names the Land in every language, within what a search result shows", () => {
    for (const l of LIVE_LANGS) for (const { code } of LANDS) {
      const name = landName(l, code);
      const h = stateHead(l, code, name);
      expect([name, h.title.includes(name), h.description.includes(name)], `${l} ${code}`).toEqual([expect.stringMatching(/^\p{L}/u), true, true]);
      expect(h.title.length, `${l} ${code}`).toBeLessThanOrEqual(100);
      expect(h.description.length, `${l} ${code}`).toBeLessThanOrEqual(240);
      expect(`${h.title}${h.description}`, `${l} ${code}`).not.toMatch(/[<>{}]|undefined|null/u);
    }
    expect(landName("en", "09")).toBe("Bavaria");
  });

  it("a code is a Land's by its slug, and the other way round; no other code has a page", () => {
    expect(LANDS.map((l) => [stateCodeOf(l.slug), landPath("de", l.code)])).toEqual(LANDS.map((l) => [l.code, `/de/state/${l.slug}`]));
    expect([stateCodeOf("atlantis"), landPath("de", "17"), landPath("de", "")]).toEqual([null, null, null]);
  });
});

describe("the sitemap's list", () => {
  it("sixteen entries, each with its alternates in every language and x-default", () => {
    const xml = statesLangXml("fr", stateListOf(READ).map((e) => ({ slug: e.slug })));
    const urls = xml.split("<url>").slice(1);
    expect(urls).toHaveLength(16);
    urls.forEach((u, i) => {
      expect(u.match(/<loc>([^<]*)<\/loc>/)?.[1]).toBe(`https://viafrei.de/fr/state/${LAND_SLUGS[i]!}`);
      // the list's day is the traffic's, today on every day: none (viafrei-web#358)
      expect(u).not.toContain("lastmod");
      expect([...u.matchAll(/hreflang="/g)]).toHaveLength(LIVE_LANGS.length + 1);
      for (const l of LIVE_LANGS) expect(u).toContain(`hreflang="${l}" href="https://viafrei.de/${l}/state/${LAND_SLUGS[i]!}"`);
    });
  });
});

describe("the page's graph (MF1)", () => {
  it("an AdministrativeArea in Germany with the Land's ISO code, and no fuel, no price, no figure", () => {
    for (const l of LIVE_LANGS) {
      const name = landName(l, "09");
      const h = stateHead(l, "09", name);
      const txt = stateJsonLd(l, name, "BY", h.title, h.description, statePath(l, "bayern"));
      const g = (JSON.parse(txt) as { "@graph": { "@type": string; identifier?: unknown; name?: unknown; containedInPlace?: { identifier?: unknown } }[] })["@graph"];
      const area = g.find((n) => n["@type"] === "AdministrativeArea");
      expect(area?.identifier, l).toBe("DE-BY");
      expect(area?.name, l).toBe(name);
      expect(area?.containedInPlace?.identifier).toBe("DE");
      // the site's own nodes (Organization, WebSite) describe the whole site, fuel included, on every page; the page's are judged
      // — the graph opens with those two (`siteNodes`), and everything after them is the page's
      expect(g.slice(0, 2).map((n) => n["@type"]).sort(), l).toEqual(["Organization", "WebSite"]);
      const own = JSON.stringify(g.slice(2));
      expect(g.length, l).toBeGreaterThanOrEqual(5);
      // whole words: "superficie" (fr/es/it: area) is a fact the page states, "Super" the grade it does not
      expect(own, l).not.toMatch(/\b(?:fuel|kraftstoff\w*|diesel|e10|e5|super|eur|price\w*|offers?|tankstellen?)\b|€/i);
      expect(g.some((n) => /Offer|Product|GasStation/.test(n["@type"]))).toBe(false);
    }
  });
});
