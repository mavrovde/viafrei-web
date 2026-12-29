/**
 * How many clicks a page is from the home page, by plain links alone (viafrei-web#358): the pages are rendered over the
 * API's stand-in and walked from the home page as a crawler walks them, through the pages that lead on (the indexes, the
 * motorways, the Länder, the places and the stations). Every exit and every place the sitemaps list is at most three
 * clicks away; the page of a single site stands behind its station or a place, and how is held at the end.
 */
import { all } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SITE_ORIGIN } from "../src/site/endpoints.js";
import type { Lang } from "../src/site/pages.js";
import { sitemapFiles } from "./sitemap-files.js";
import { startSitePages, type SitePages } from "./site-pages.js";

const MAX_CLICKS = 3;
/** The pages that lead on, each with its file and its route's parameters. */
const HUBS: readonly { readonly path: RegExp; readonly file: string; readonly params: readonly string[] }[] = [
  { path: /^$/u, file: "[lang]/index.astro", params: [] },
  { path: /^\/(autobahn|states|station|road|news|examples)(?:\?.*)?$/u, file: "[lang]/$1.astro", params: [] },
  { path: /^\/autobahn\/(a\d+)$/u, file: "[lang]/autobahn/[road]/[...rest].astro", params: ["road"] },
  { path: /^\/state\/([a-z-]+)$/u, file: "[lang]/state/[slug].astro", params: ["slug"] },
  { path: /^\/place\/([^/?]+)$/u, file: "[lang]/place/[slug].astro", params: ["slug"] },
  { path: /^\/station\/([^/?]+)$/u, file: "[lang]/station/[slug].astro", params: ["slug"] },
];
/** The kinds of page a link can lead to, by their address. */
const KINDS: Readonly<Record<string, RegExp>> = {
  motorway: /^\/autobahn\/a\d+$/u,
  exit: /^\/autobahn\/a\d+\/exit-[^/]+$/u,
  place: /^\/place\/[^/]+$/u,
  state: /^\/state\/[^/]+$/u,
  station: /^\/station\/[^/]+$/u,
  road: /^\/road\/.+$/u,
};

let site: SitePages;
beforeAll(async () => {
  site = await startSitePages();
}, 180_000);
afterAll(() => site.close());

/** The lists of the station and road indexes stand under a query (`?land=05`): it is a part of their address. */
const LISTS = /^\/(?:station|road)$/u;
/** The addresses of a language's pages that a page links, without the language and its anchor. */
function linksOf(html: string, base: string, lang: Lang): readonly string[] {
  return all(html, "a[href]").flatMap((a) => {
    if ((a.attrs["rel"] ?? "").includes("nofollow")) return [];
    const u = new URL(a.attrs["href"] ?? "", `${SITE_ORIGIN}${base}`);
    const [, l, rest = ""] = /^\/([a-z]{2})(\/.*)?$/u.exec(u.pathname) ?? [];
    return u.origin === SITE_ORIGIN && l === lang ? [LISTS.test(rest) ? `${rest}${u.search}` : rest] : [];
  });
}

/** Each address reached from the home page of a language, with the clicks to it, `far` clicks at most. */
async function walk(lang: Lang, far: number): Promise<ReadonlyMap<string, number>> {
  const depth = new Map([["", 0]]);
  // the map grows while it is walked, nearest first
  for (const [path, clicks] of depth) {
    const hub = HUBS.find((h) => h.path.test(path));
    if (hub === undefined || clicks >= far) continue;
    const [, part = ""] = hub.path.exec(path) ?? [];
    const address = `/${lang}${path}`;
    // the stand-in holds no page for a few towns linked by name: the 404 they are rewritten to is no page of the container's
    const r = await site.answer(hub.file.replace("$1", part), address, { lang, ...Object.fromEntries(hub.params.map((p) => [p, part])) }, lang).catch(() => new Response(null, { status: 404 }));
    // a page that moved or is not there leads nowhere
    if (r.status !== 200) continue;
    for (const to of linksOf(await r.text(), address, lang)) if (!depth.has(to)) depth.set(to, clicks + 1);
  }
  return depth;
}

/** The addresses the sitemap files of these kinds list in a language, without it. */
async function listedIn(lang: Lang, kinds: RegExp): Promise<readonly string[]> {
  const own = `${SITE_ORIGIN}/${lang}`;
  return (await sitemapFiles()).flatMap((f) => (kinds.test(f.path) && !f.index ? f.names : [])).flatMap((u) => (u.startsWith(`${own}/`) ? [u.slice(own.length)] : []));
}

describe.each(["de", "lv"] as const)("the clicks from the home page: %s", (lang) => {
  let depth: ReadonlyMap<string, number>;
  let listed: readonly string[];
  beforeAll(async () => {
    // one click further in German, for the pages of a single site
    depth = await walk(lang, lang === "de" ? MAX_CLICKS + 1 : MAX_CLICKS);
    listed = await listedIn(lang, /-(?:places|exits|motorways|states|stations|roads|stops|charging|fuel)-/u);
  }, 240_000);

  it.each(Object.keys(KINDS))("every %s page the sitemaps list is within three", (kind) => {
    const pages = listed.filter((p) => KINDS[kind]?.test(p));
    expect(pages.length).toBeGreaterThan(0);
    expect(pages.filter((p) => (depth.get(p) ?? Number.POSITIVE_INFINITY) > MAX_CLICKS)).toEqual([]);
  });
  it("the deepest of each kind the sitemaps list", () => {
    const deepest = Object.fromEntries(Object.entries(KINDS).map(([kind, at]) => [kind, Math.max(...listed.filter((p) => at.test(p)).map((p) => depth.get(p) ?? Number.POSITIVE_INFINITY))]));
    expect(deepest).toEqual({ motorway: 2, exit: 3, place: 3, state: 2, station: 3, road: 2 });
  });
  it("a stop is one click from its station, a charging site from a place it is near; no plain link leads to a filling station", () => {
    const stops = listed.filter((p) => p.includes("/stop/"));
    expect(stops.length).toBeGreaterThan(0);
    for (const p of stops) expect(depth.get(p), p).toBeLessThanOrEqual((depth.get(p.replace(/\/stop\/.*$/u, "")) ?? Number.NaN) + 1);
    const reached = (at: RegExp): readonly number[] => [...depth].flatMap(([p, n]) => (at.test(p) ? [n] : []));
    // a place names the sites around it alone: one that no place page names stands in the sitemaps only
    expect(Math.min(...reached(/^\/charging\/./u))).toBe(2);
    // the lists of filling stations carry prices: they are loaded in the reader's browser and are for no crawler (#1167)
    expect(listed.some((p) => p.startsWith("/fuel/"))).toBe(true);
    expect(reached(/^\/fuel\/./u)).toEqual([]);
  });
  it("a page nothing links is not reached", () => {
    expect([depth.has("/place/nirgendwo"), depth.has("/autobahn/a7/exit-999-nirgendwo")]).toEqual([false, false]);
  });
});
