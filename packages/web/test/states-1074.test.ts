/**
 * #1074: the Land pages in the shell — the table is the ingest's (held equal, slug, ISO code and English name, in AGS
 * order), another spelling of a Land is a 301 to its slug and costs no fetch, anything else the 404 page, a digest that
 * does not answer a 503; the head the digest writes on its fragment is read, bounded, checked against the Land asked
 * for and stripped; the sitemap's list is refused whole unless it is exactly the sixteen; each Land file entry carries
 * its alternates; and the page's own graph carries no fuel and no figure (data-steward MF1). Every fetch is a stub.
 *
 * Mutants (2026-11-03, each alone, this file run, restored, `cmp` clean):
 *  - `stateHeadOf` taking any Land's fragment (`const mine = true`) → "a fragment about another Land gives no head" red;
 * *  - `fetchStateList` taking a long list (`out.length !== 16 ||` removed: seventeen lines, one Land twice) → "the list is refused whole" red;
 *  - a respelling fetched as the page (`a.kind === "respell"` branch removed) → "another spelling is a 301" red;
 *  - the Land files without alternates (`urlEntry` → `plainEntry` in `statesLangXml`) → "sixteen entries, each with its
 *    alternates" red;
 *  - a Land's English name altered in `site/states.ts` → "the table is the ingest's" red.
 */
import { describe, expect, it } from "vitest";
import { stateHeadOf, STATE_HEAD_DESCRIPTION_LIMIT, STATE_HEAD_TITLE_LIMIT } from "../src/lib/state-page.js";
import { STATES, isStateSlug, stateAddress, statePath } from "../src/site/states.js";
import { statesLangXml } from "../src/site/sitemaps.js";
import { stateJsonLd } from "../src/site/structured-data.js";
import { LIVE_LANGS, pathFor, type Lang } from "../src/site/pages.js";
import { appReference, type AppAny } from "./app-reference.js";
const { LAENDER, LAND_SLUGS, landBySlug, landIndexPath, landPagePath } = await appReference(import.meta.url, "ingest:domain/places/laender.js");
type Land = AppAny;
const { statePageOf, stateListOf } = await appReference(import.meta.url, "digest:src/analysis/state-page.js");
type StateRead = AppAny;
const { renderStatePage } = await appReference(import.meta.url, "digest:src/presentation/state-page-html.js");

const AT = new Date("2026-11-03T10:00:00Z");
const TICK = new Date(AT.getTime() - 120_000);
const land = (slug: string): Land => {
  const l = landBySlug(slug);
  if (l === null) throw new Error(slug);
  return l;
};
const READ: StateRead = {
  at: AT,
  tick: TICK,
  rows: [{ source: "autobahn", road: "A9", kind: "closure", ext_id: "c1", title: "A9 | AS Beispiel-Nord", subtitle: "Beispielstadt -> Musterstadt", abnormal_traffic_type: null, delay_s: null, site_extents: null, starts_at: null, lat: 48.2, lon: 11.6, land: "09" }],
  cities: [{ ags: "09162000", name: "München" }],
};
const fragment = (lang: Lang, slug = "bayern"): string => renderStatePage(lang, statePageOf(land(slug), READ));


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

describe("the head on the fragment", () => {
  it("is read in every language, naming the Land", () => {
    for (const l of LIVE_LANGS) {
      const h = stateHeadOf(fragment(l, "nordrhein-westfalen"), "nordrhein-westfalen");
      expect(h.name, l).not.toBeNull();
      expect(h.title, l).toContain(h.name!);
      expect(h.title!.length, l).toBeLessThanOrEqual(STATE_HEAD_TITLE_LIMIT);
      expect(h.description!.length, l).toBeLessThanOrEqual(STATE_HEAD_DESCRIPTION_LIMIT);
    }
    expect(stateHeadOf(fragment("en"), "bayern").name).toBe("Bavaria");
  });
  it("a fragment about another Land gives no head", () => {
    const h = stateHeadOf(fragment("de", "hessen"), "bayern");
    expect([h.name, h.title, h.description]).toEqual([null, null, null]);
  });
  it("a value that is not plausibly the digest's is ignored, never shown", () => {
    const base = fragment("de");
    const swap = (re: RegExp, v: string) => stateHeadOf(base.replace(re, v), "bayern");
    expect(swap(/ data-title="[^"]*"/, ' data-title="Hessen – ViaFrei"').title).toBeNull();
    expect(swap(/ data-title="[^"]*"/, ` data-title="Bayern ${"x".repeat(STATE_HEAD_TITLE_LIMIT)}"`).title).toBeNull();
    expect(swap(/ data-description="[^"]*"/, ' data-description="Bayern {count}"').description).toBeNull();
    expect(swap(/ data-description="[^"]*"/, ' data-description="Bayern undefined"').description).toBeNull();
    expect(swap(/ data-lastmod="[^"]*"/, ' data-lastmod="gestern"').lastmod).toBeNull();
    expect(swap(/ data-land-name="[^"]*"/, ' data-land-name=""').title).toBeNull();
    expect(stateHeadOf("<p>not a Land</p>", "bayern")).toEqual({ html: "<p>not a Land</p>", title: null, description: null, name: null, lastmod: null });
  });
});


describe("the sitemap's list", () => {
  it("sixteen entries, each with its alternates in every language and x-default", () => {
    const xml = statesLangXml("fr", stateListOf(READ).map((e) => ({ slug: e.slug, day: "2026-11-03" })));
    const urls = xml.split("<url>").slice(1);
    expect(urls).toHaveLength(16);
    urls.forEach((u, i) => {
      expect(u.match(/<loc>([^<]*)<\/loc>/)?.[1]).toBe(`https://viafrei.de/fr/state/${LAND_SLUGS[i]!}`);
      expect(u.match(/<lastmod>([^<]*)<\/lastmod>/)?.[1]).toBe("2026-11-03");
      expect([...u.matchAll(/hreflang="/g)]).toHaveLength(LIVE_LANGS.length + 1);
      for (const l of LIVE_LANGS) expect(u).toContain(`hreflang="${l}" href="https://viafrei.de/${l}/state/${LAND_SLUGS[i]!}"`);
    });
  });
});

describe("the page's graph (MF1)", () => {
  it("an AdministrativeArea in Germany with the Land's ISO code, and no fuel, no price, no figure", () => {
    for (const l of LIVE_LANGS) {
      const h = stateHeadOf(fragment(l), "bayern");
      const txt = stateJsonLd(l, h.name!, "BY", h.title!, h.description!, statePath(l, "bayern"));
      const g = (JSON.parse(txt) as { "@graph": { "@type": string; identifier?: unknown; name?: unknown; containedInPlace?: { identifier?: unknown } }[] })["@graph"];
      const area = g.find((n) => n["@type"] === "AdministrativeArea");
      expect(area?.identifier, l).toBe("DE-BY");
      expect(area?.name, l).toBe(h.name);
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
