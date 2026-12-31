/**
 * THE SITEMAP RULE, in one place:
 *
 *   - Named are the pages of the page map and the strong kinds: towns, motorways, exits, stations, roads, Länder and
 *     filling stations, in every live language. A filling station's entry is its page's address and day alone, never a
 *     price, a name or another datum of its record (data steward, 2026-12-29); plain links to these pages are few, for
 *     the lists that name a station carry prices and are loaded in the reader's browser. The page of a single charging
 *     site or stop is online and may be indexed, but no sitemap, no index and no line of robots.txt names it: a stop is
 *     linked from its station, a charging site from places near it.
 *   - The pages on fuel and on charging in a town are named by the same rule as the town's own (the same people, the same
 *     order), where we know a station or a site there.
 *   - A file lists only pages that name themselves as their canonical (a copy of the German page, `i18n/original.ts`, is
 *     in none), and all of its kind that may be indexed; of the towns those of `PLACE_SITEMAP_MIN_POPULATION` people or
 *     more, the largest first.
 *   - One file a kind and language, `/sitemap-<kind>-<lang>.xml`. The languages of a list differ in the address's prefix
 *     alone, so it is written and kept once, in German; `urlsetIn` gives it in the language asked for. A file of more
 *     than the protocol's 50,000 addresses is never written (`urlset`): the largest kind holds about a quarter of that.
 *   - `/sitemap.xml` is the one urlset of the page map (the deploy submits its addresses). `/sitemap-index.xml` names it
 *     and every kind's file; `/sitemap-places.xml` names the towns' files. robots.txt names them all (`ALL_SITEMAPS`).
 *   - An entry is its address and the day its content last changed, or no day; an index gives a file the newest day in
 *     it. Never the build's or the request's day. A page's other languages stand in its own head alone.
 */
import { DEFAULT_LANG, LIVE_LANGS, PAGES, type Lang } from "./pages.js";
import { SITE_ORIGIN } from "./endpoints.js";
import { lastmodOf } from "./lastmod.js";
import { placePath } from "./places.js";
import { motorwayExitPath, motorwayPath } from "./motorways.js";
import { stationPath } from "./stations.js";
import { roadPath } from "./roads.js";
import { energyPath, type EnergyKind, townEnergyPath } from "./energy.js";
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
/** The filling station pages of one language (`/sitemap-fuel-<lang>.xml`). */
export const fuelSitemap = (lang: Lang): `/${string}` => `/sitemap-fuel-${lang}.xml`;
/** The pages on fuel or charging in a town of one language (`/sitemap-town-fuel-<lang>.xml`, `/sitemap-town-charging-<lang>.xml`). */
export const townEnergySitemap = (kind: EnergyKind, lang: Lang): `/${string}` => `/sitemap-town-${kind}-${lang}.xml`;
/** #1074: the sixteen Land pages of one language (`/sitemap-states-<lang>.xml`). */
export const statesSitemap = (lang: Lang): `/${string}` => `/sitemap-states-${lang}.xml`;

const HEAD = `<?xml version="1.0" encoding="UTF-8"?>\n`;
const URLSET = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`;

/**
 * One `<url>`: its address in `lang` and its lastmod. The other languages of a page stand in its own head and nowhere
 * else (viafrei-web#358): with 23 hreflang links an entry they were 95 % of a file (2.4.2).
 */
export function urlEntry(lang: Lang, pathOf: (l: Lang) => string, day: string | null): string {
  return `<url><loc>${SITE_ORIGIN}${pathOf(lang)}</loc>${day === null ? "" : `<lastmod>${day}</lastmod>`}</url>`;
}

/** The most addresses the protocol allows a file; a search engine refuses a longer one whole. */
export const SITEMAP_MAX_URLS = 50_000;
/** A file of these entries. More than a file may hold is an error, never a file cut short: the last one written stands. */
export function urlset(entries: readonly string[]): string {
  if (entries.length > SITEMAP_MAX_URLS) throw new RangeError(`a sitemap of ${String(entries.length)} addresses: at most ${String(SITEMAP_MAX_URLS)} in a file`);
  return `${HEAD}${URLSET}${entries.join("")}</urlset>\n`;
}

/** What a page address starts with in `lang`, in a file. */
const locIn = (lang: Lang): string => `<loc>${SITE_ORIGIN}/${lang}/`;
/** A list's file written in German, in `lang`: every address of the lists has its language as the first part of its path. */
export const urlsetIn = (lang: Lang, german: string): string => (lang === DEFAULT_LANG ? german : german.replaceAll(locIn(DEFAULT_LANG), locIn(lang)));

/** The place pages in one language, in the order given (population descending). No lastmod: no list gives a day a page changed. */
export function placesLangXml(lang: Lang, slugs: readonly string[]): string {
  return urlset(slugs.map((slug) => urlEntry(lang, (l) => placePath(l, slug), null)));
}

/** The pages on fuel or charging in a town in one language, in the order given (population descending). No lastmod, as the towns' own. */
export function townEnergyLangXml(kind: EnergyKind, lang: Lang, slugs: readonly string[]): string {
  return urlset(slugs.map((slug) => urlEntry(lang, (l) => townEnergyPath(kind, l, slug), null)));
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

/** The filling station pages in one language, in the catalogue's order: address and the day the station's record last changed, nothing else. */
export function fuelLangXml(lang: Lang, stations: readonly { readonly slug: string; readonly day: string | null }[]): string {
  return urlset(stations.map((st) => urlEntry(lang, (l) => energyPath("fuel", l, st.slug), st.day)));
}

/**
 * #1074: the sixteen Land pages in one language, in AGS order (the digest's list). No lastmod: the list's day is the traffic's, today on every day.
 */
export function statesLangXml(lang: Lang, states: readonly { readonly slug: string }[]): string {
  return urlset(states.map((st) => urlEntry(lang, (l) => statePath(l, st.slug), null)));
}

/** The newest of some days, or null when none is known. */
export const newestDay = (days: readonly (string | null)[]): string | null => days.filter((d): d is string => d !== null).sort(codeUnitOrder).at(-1) ?? null;

/** A sitemap index: each file with the newest lastmod of what it lists. */
export function sitemapIndexXml(files: readonly { readonly path: `/${string}`; readonly lastmod: string | null }[]): string {
  const body = files.map((f) => `<sitemap><loc>${SITE_ORIGIN}${f.path}</loc>${f.lastmod === null ? "" : `<lastmod>${f.lastmod}</lastmod>`}</sitemap>`).join("");
  return `${HEAD}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</sitemapindex>\n`;
}

/** The newest day of each list whose entries carry one. */
export type IndexDays = Readonly<Record<"stations" | "roads" | "fuel", string | null>>;
/**
 * The files `/sitemap-index.xml` names, each with the newest lastmod of what it lists: the pages file from the map, the
 * station, road and filling station files from their lists (`days`); a file whose entries carry none has none.
 */
export function indexFiles(days: IndexDays = { stations: null, roads: null, fuel: null }): readonly { readonly path: `/${string}`; readonly lastmod: string | null }[] {
  const pagesDay = newestDay(PAGES.filter((p) => p.id !== "404").flatMap((p) => SITEMAP_LANGS.map((l) => lastmodOf(p.id, l))));
  const dated = (pathOf: (l: Lang) => `/${string}`, lastmod: string | null) => SITEMAP_LANGS.map((l) => ({ path: pathOf(l), lastmod }));
  return [
    { path: PAGES_SITEMAP, lastmod: pagesDay },
    ...placeIndexFiles(),
    ...dated(motorwaysSitemap, null),
    ...dated(exitsSitemap, null),
    ...dated(stationsSitemap, days.stations),
    ...dated(roadsSitemap, days.roads),
    ...dated(fuelSitemap, days.fuel),
    ...dated(statesSitemap, null),
    ...dated((l) => townEnergySitemap("fuel", l), null),
    ...dated((l) => townEnergySitemap("charging", l), null),
  ];
}

/** The place files `/sitemap-places.xml` names. */
export const placeIndexFiles = (): readonly { readonly path: `/${string}`; readonly lastmod: string | null }[] => SITEMAP_LANGS.map((l) => ({ path: placesSitemap(l), lastmod: null }));

/** Every sitemap the site serves, the two indexes and all they name; robots.txt names each. */
export const ALL_SITEMAPS: readonly `/${string}`[] = [SITEMAP_INDEX, PLACES_INDEX, ...indexFiles().map((f) => f.path)];

/** The sitemaps' max-age (`WEB_SITEMAP_MAX_AGE_S`). */
export const SITEMAP_MAX_AGE_S = SETTINGS.sitemapMaxAgeS;
export const XML_HEADERS = { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": `public, max-age=${String(SITEMAP_MAX_AGE_S)}` } as const;
