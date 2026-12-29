/**
 * How many clicks a page is from the home page, by plain links alone (viafrei-web#358): the pages are rendered over the
 * API's stand-in and walked from the home page as a crawler walks them, through the pages that lead on (the indexes, the
 * motorways, the Länder). Every exit and every place the sitemaps list is at most three clicks away.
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

/** Each address reached from the home page of a language, with the clicks to it. */
async function walk(lang: Lang): Promise<ReadonlyMap<string, number>> {
  const depth = new Map([["", 0]]);
  // the map grows while it is walked, nearest first
  for (const [path, clicks] of depth) {
    const hub = HUBS.find((h) => h.path.test(path));
    if (hub === undefined || clicks >= MAX_CLICKS) continue;
    const [, part = ""] = hub.path.exec(path) ?? [];
    const address = `/${lang}${path}`;
    const r = await site.answer(hub.file.replace("$1", part), address, { lang, ...Object.fromEntries(hub.params.map((p) => [p, part])) }, lang);
    // a page that moved or is not there leads nowhere
    if (r.status !== 200) continue;
    for (const to of linksOf(await r.text(), address, lang)) if (!depth.has(to)) depth.set(to, clicks + 1);
  }
  return depth;
}

describe.each(["de", "lv"] as const)("the clicks from the home page: %s", (lang) => {
  let depth: ReadonlyMap<string, number>;
  let listed: readonly string[];
  beforeAll(async () => {
    depth = await walk(lang);
    listed = (await sitemapFiles()).flatMap((f) => (/-(?:places|exits|motorways|states|stations|roads)-/u.test(f.path) && !f.index ? f.names : [])).flatMap((u) => (u.startsWith(`${SITE_ORIGIN}/${lang}/`) ? [u.slice(`${SITE_ORIGIN}/${lang}`.length)] : []));
  }, 180_000);

  it.each(Object.keys(KINDS))("every %s page the sitemaps list is within three", (kind) => {
    const pages = listed.filter((p) => KINDS[kind]?.test(p));
    expect(pages.length).toBeGreaterThan(0);
    expect(pages.filter((p) => !depth.has(p))).toEqual([]);
  });
  it("the deepest of each kind the sitemaps list", () => {
    const deepest = Object.fromEntries(Object.entries(KINDS).map(([kind, at]) => [kind, Math.max(...listed.filter((p) => at.test(p)).map((p) => depth.get(p) ?? Number.POSITIVE_INFINITY))]));
    expect(deepest).toEqual({ motorway: 2, exit: 3, place: 3, state: 2, station: 3, road: 2 });
  });
  it("a page nothing links is not reached", () => {
    expect([depth.has("/place/nirgendwo"), depth.has("/autobahn/a7/exit-999-nirgendwo")]).toEqual([false, false]);
  });
});
