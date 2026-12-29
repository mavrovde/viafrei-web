/**
 * THE SITEMAP RULE (#715, 2.1.13; #49), in one place:
 *
 *   - The sitemaps are in EVERY live language (viafrei-web#358; de and en alone from #49 until then): `SITEMAP_LANGS`.
 *     A file lists only pages that name themselves as their canonical; a page that is a copy of the German one
 *     (`i18n/original.ts`) is in none. Each kind lists all of its pages that may be indexed, but for the places: every
 *     Gemeinde has a page, the file holds those of `PLACE_SITEMAP_MIN_POPULATION` people or more, as the Land pages do.
 *   - An entry is its address and lastmod, nothing more. A page's other languages (hreflang) are named in ONE place, its
 *     own head (`Base.astro`); `test/sitemaps.test.ts` holds each file to it.
 *   - The languages of a list differ in the address's prefix alone, so a list is written once, in German, and kept once;
 *     `urlsetIn` gives it in the language asked for (`lib/sitemap-held.ts`).
 *   - The large lists are split PER LANGUAGE: `/sitemap-places-<lang>.xml`
 *     (every Gemeinde of 10 000 people or more, the digest's place index),
 *     `/sitemap-motorways-<lang>.xml` (every motorway of the register) and,
 *     since #1025, `/sitemap-exits-<lang>.xml` (every exit page that
 *     names itself as its canonical, `features/motorway/exit-register.ts`) and, since #1041,
 *     `/sitemap-stations-<lang>.xml` (every DB station's page) and, since #1027,
 *     `/sitemap-roads-<lang>.xml` (the indexable Bundes- and Landesstraße pages) and, since #1074,
 *     `/sitemap-states-<lang>.xml` (the sixteen Land pages).
 *   - THE PARTED FILES (owner 2026-12-21, which supersedes #49 A's retirement of the charging sitemaps): every charging site page, every fuel station
 *     page and, since the owner's order of 2026-12-22 (which reverses the 2026-11-15 "only stops with departures"
 *     rule: every stop, no filter), every stop page around a station (`/<lang>/station/<slug>/stop/<key>`,
 *     indexable since the same order) that answers 200. Each kind is ALWAYS a sitemap index of its own, `/sitemap-<kind>-<lang>.xml`, naming numbered urlset
 *     parts `/sitemap-<kind>-<lang>-<n>.xml` (n from 1), each one catalogue page of at most `SITEMAP_PART_MAX_URLS`
 *     addresses and `SITEMAP_PART_MAX_BYTES` bytes (`lib/sitemap-parts.ts`): a stable shape whatever the count, so a
 *     declared address never turns from a urlset into an index. robots.txt names the kind indexes; `/sitemap-index.xml`
 *     names their PARTS directly, never a kind index, since an index may not nest another (the protocol; the
 *     submission tool refuses it). A part's address carries no "index". Entries are address and lastmod only
 *     (`urlEntry`).
 *     The fuel station pages are listed the same way (owner ruling 2026-12-21, supersedes #1167 S1): the
 *     files name each page's address and lastmod alone, never a price or other station data.
 *   - `/sitemap-index.xml` names every sitemap; `/sitemap-places.xml` (the
 *     address search engines already hold since #564) is an index of the place
 *     files. `/sitemap.xml` stays the one urlset of the page map in the sitemap
 *     languages, because the deploy's IndexNow diff reads its `<loc>`s
 *     (`the deploy`) and a sitemap index there would submit sitemap
 *     addresses as pages. `robots.txt` names every one of them.
 *   - Large towns first: the place files keep the digest's order, population
 *     descending (`GEMEINDE_INDEX_SQL`); motorways in natural order (A1, A2, …).
 *   - `lastmod` is REAL on every entry: the day that page's content last
 *     changed (`generated/lastmod.json`, per page and language — the place and
 *     motorway pages by their template, since a live figure is not a change a
 *     search engine should re-read daily for), and in an index the newest day
 *     of the file it names. Never the build's or the request's day.
 */
import { DEFAULT_LANG, LIVE_LANGS, PAGES, type Lang } from "./pages.js";
import { SITE_ORIGIN } from "./endpoints.js";
import { lastmodOf } from "./lastmod.js";
import { placePath } from "./places.js";
import { motorwayExitPath, motorwayPath } from "./motorways.js";
import { stationPath } from "./stations.js";
import { roadPath } from "./roads.js";
import { statePath } from "./states.js";
import { codeUnitOrder } from "../lib/text-scan.js";
import { SETTINGS } from "../lib/settings.js";

/** The languages a sitemap lists: every live one (viafrei-web#358). */
export const SITEMAP_LANGS: readonly Lang[] = LIVE_LANGS;

export const SITEMAP_INDEX = "/sitemap-index.xml";
export const PAGES_SITEMAP = "/sitemap.xml";
const PLACES_INDEX = "/sitemap-places.xml";
export const placesSitemap = (lang: Lang): `/${string}` => `/sitemap-places-${lang}.xml`;
export const motorwaysSitemap = (lang: Lang): `/${string}` => `/sitemap-motorways-${lang}.xml`;
/** #1025: the indexable exit pages of one language (`/sitemap-exits-<lang>.xml`). */
export const exitsSitemap = (lang: Lang): `/${string}` => `/sitemap-exits-${lang}.xml`;
/** #1041: the station pages of one language (`/sitemap-stations-<lang>.xml`). */
export const stationsSitemap = (lang: Lang): `/${string}` => `/sitemap-stations-${lang}.xml`;
/** #1027: the indexable road pages of one language (`/sitemap-roads-<lang>.xml`). */
export const roadsSitemap = (lang: Lang): `/${string}` => `/sitemap-roads-${lang}.xml`;
/** #1074: the sixteen Land pages of one language (`/sitemap-states-<lang>.xml`). */
export const statesSitemap = (lang: Lang): `/${string}` => `/sitemap-states-${lang}.xml`;

/** A kind whose files would be parted: an index of numbered urlset parts (owner 2026-12-21). */
export type SitemapPartKind = "charging" | "fuel" | "stops";
/**
 * The parted kinds the site serves. `fuel` since the owner ruling 2026-12-21 (supersedes #1167 S1, which
 * held the fuel station pages out of every list): its files name the pages' addresses and lastmod alone, and
 * `test/no-fuel-list-1167.test.ts` guards that no price or other station data enters them. `stops` since the owner's
 * order of 2026-12-22: every stop the catalogue lists, with no departure filter.
 */
export const SITEMAP_PART_KINDS: readonly SitemapPartKind[] = ["charging", "fuel", "stops"];
/** A parted kind's index in one language (`/sitemap-<kind>-<lang>.xml`), which robots.txt names. */
export const partedSitemap = (kind: SitemapPartKind, lang: Lang): `/${string}` => `/sitemap-${kind}-${lang}.xml`;
/** Part `n` (from 1) of a parted kind in one language (`/sitemap-<kind>-<lang>-<n>.xml`): a urlset. */
export const partSitemap = (kind: SitemapPartKind, lang: Lang, n: number): `/${string}` => `/sitemap-${kind}-${lang}-${String(n)}.xml`;

/** Every sitemap the site serves, the index first; robots.txt names each: every language's files, and the parted kinds' indexes. */
export const ALL_SITEMAPS: readonly `/${string}`[] = [SITEMAP_INDEX, PAGES_SITEMAP, PLACES_INDEX, ...SITEMAP_LANGS.map(placesSitemap), ...SITEMAP_LANGS.map(motorwaysSitemap), ...SITEMAP_LANGS.map(exitsSitemap), ...SITEMAP_LANGS.map(stationsSitemap), ...SITEMAP_LANGS.map(roadsSitemap), ...SITEMAP_LANGS.map(statesSitemap), ...SITEMAP_PART_KINDS.flatMap((k) => SITEMAP_LANGS.map((l) => partedSitemap(k, l)))];

const HEAD = `<?xml version="1.0" encoding="UTF-8"?>\n`;
const URLSET = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`;

/**
 * One `<url>`: its address in `lang` and its lastmod. The other languages of a page stand in its own head and nowhere
 * else (viafrei-web#358): with 23 hreflang links an entry they were 95 % of a file (2.4.2).
 */
export function urlEntry(lang: Lang, pathOf: (l: Lang) => string, day: string | null): string {
  return `<url><loc>${SITE_ORIGIN}${pathOf(lang)}</loc>${day === null ? "" : `<lastmod>${day}</lastmod>`}</url>`;
}

export const urlset = (entries: readonly string[]): string => `${HEAD}${URLSET}${entries.join("")}</urlset>\n`;

/** What a page address starts with in `lang`, in a file. */
const locIn = (lang: Lang): string => `<loc>${SITE_ORIGIN}/${lang}/`;
/** A list's file written in German, in `lang`: every address of the lists has its language as the first part of its path. */
export const urlsetIn = (lang: Lang, german: string): string => (lang === DEFAULT_LANG ? german : german.replaceAll(locIn(DEFAULT_LANG), locIn(lang)));

/** The place pages in one language, in the order given (population descending). No lastmod: no list gives a day a page changed. */
export function placesLangXml(lang: Lang, slugs: readonly string[]): string {
  return urlset(slugs.map((slug) => urlEntry(lang, (l) => placePath(l, slug), null)));
}

/** The motorway pages in one language, natural order. No lastmod: what is reported on a road moves by the minute, what it lastingly holds has no day. */
export function motorwaysLangXml(lang: Lang, roads: readonly string[]): string {
  return urlset(roads.map((road) => urlEntry(lang, (l) => motorwayPath(l, road), null)));
}

/**
 * #1025: the exit pages in one language, in the register's order. No lastmod: the register gives none, and neither the
 * day a closure began nor the template's is a day the page's lasting content changed.
 */
export function exitsLangXml(lang: Lang, exits: readonly { readonly road: string; readonly slug: string }[]): string {
  return urlset(exits.map((e) => urlEntry(lang, (l) => motorwayExitPath(l, e.road, e.slug), null)));
}

/**
 * #1041: the station pages in one language, in the digest's order (by slug). A page's lastmod is the day its record
 * last changed (a closure or a rename moves it, a live figure does not); a record without a day gives none.
 */
export function stationsLangXml(lang: Lang, stations: readonly { readonly slug: string; readonly day: string | null }[]): string {
  return urlset(stations.map((st) => urlEntry(lang, (l) => stationPath(l, st.slug), st.day)));
}

/**
 * #1027: the indexable road pages in one language, in the digest's order (by id). A road's lastmod is the day an item
 * on it last appeared or ended — the digest's, never the request's.
 */
export function roadsLangXml(lang: Lang, roads: readonly { readonly id: string; readonly day: string | null }[]): string {
  return urlset(roads.map((r) => urlEntry(lang, (l) => roadPath(l, r.id), r.day)));
}

/**
 * #1074: the sixteen Land pages in one language, in AGS order (the digest's list). No lastmod: the list's day is the traffic's, today on every day.
 */
export function statesLangXml(lang: Lang, states: readonly { readonly slug: string }[]): string {
  return urlset(states.map((st) => urlEntry(lang, (l) => statePath(l, st.slug), null)));
}

/** A part file of a parted kind in one language: address and lastmod only (`urlEntry`), in the catalogue's order. */
export function partLangXml(lang: Lang, entries: readonly { readonly pathOf: (l: Lang) => string; readonly day: string | null }[]): string {
  return urlset(entries.map((e) => urlEntry(lang, e.pathOf, e.day)));
}

/** The newest of some days, or null when none is known. */
export const newestDay = (days: readonly (string | null)[]): string | null => days.filter((d): d is string => d !== null).sort(codeUnitOrder).at(-1) ?? null;

/** A sitemap index: each file with the newest lastmod of what it lists. */
export function sitemapIndexXml(files: readonly { readonly path: `/${string}`; readonly lastmod: string | null }[]): string {
  const body = files.map((f) => `<sitemap><loc>${SITE_ORIGIN}${f.path}</loc>${f.lastmod === null ? "" : `<lastmod>${f.lastmod}</lastmod>`}</sitemap>`).join("");
  return `${HEAD}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</sitemapindex>\n`;
}

/**
 * The files `/sitemap-index.xml` names, each with the newest lastmod of what it lists: the pages file from the map, the
 * station and road files from their lists (`stationsDay`, `roadsDay`); a file whose entries carry none has none.
 */
export function indexFiles(stationsDay: string | null = null, roadsDay: string | null = null): readonly { readonly path: `/${string}`; readonly lastmod: string | null }[] {
  const pagesDay = newestDay(PAGES.filter((p) => p.id !== "404").flatMap((p) => SITEMAP_LANGS.map((l) => lastmodOf(p.id, l))));
  const dated = (pathOf: (l: Lang) => `/${string}`, lastmod: string | null) => SITEMAP_LANGS.map((l) => ({ path: pathOf(l), lastmod }));
  return [
    { path: PAGES_SITEMAP, lastmod: pagesDay },
    ...placeIndexFiles(),
    ...dated(motorwaysSitemap, null),
    ...dated(exitsSitemap, null),
    ...dated(stationsSitemap, stationsDay),
    ...dated(roadsSitemap, roadsDay),
    ...dated(statesSitemap, null),
  ];
}

/** The place files `/sitemap-places.xml` names. */
export const placeIndexFiles = (): readonly { readonly path: `/${string}`; readonly lastmod: string | null }[] => SITEMAP_LANGS.map((l) => ({ path: placesSitemap(l), lastmod: null }));

/** The sitemaps' max-age (`WEB_SITEMAP_MAX_AGE_S`). */
export const SITEMAP_MAX_AGE_S = SETTINGS.sitemapMaxAgeS;
export const XML_HEADERS = { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": `public, max-age=${String(SITEMAP_MAX_AGE_S)}` } as const;
