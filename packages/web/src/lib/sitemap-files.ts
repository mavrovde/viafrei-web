/**
 * The language sitemap files that read viafrei-api's lists (viafrei-web#13), built in one place so that the routes
 * (`pages/sitemap-<kind>-[lang].xml.ts`) and the boot warm-up (`sitemap-warm.ts`) build the same body the same way:
 * the list read through the sitemaps' own cache (`sitemap-api.ts`), the file written once for all languages
 * (`site/sitemaps.ts`) and kept, else the last one kept, else the 503 (`sitemap-held.ts`).
 */
import { siteApiCache } from "../home/from-api.js";
import { COUNTED_AS } from "../features/town-energy/rules.js";
import { isLang } from "../i18n/index.js";
import type { EnergyKind } from "../site/energy.js";
import { DEFAULT_LANG, type Lang } from "../site/pages.js";
import { readEnv } from "./env.js";
import { readExits } from "./exit-list.js";
import { readRoads } from "./road-list.js";
import { fuelEntriesOf, placeSlugsOf, readCatalogue, readMotorwayRoads, sitemapApiCache, stateEntriesOf, stationEntriesOf } from "./sitemap-api.js";
import { exitsLangXml, fuelLangXml, motorwaysLangXml, placesLangXml, roadsLangXml, stationsLangXml, statesLangXml, townEnergyLangXml } from "../site/sitemaps.js";
import { sitemapInLang, SITEMAP_RETRY_AFTER_S, type SitemapWritten } from "./sitemap-held.js";
import { SETTINGS } from "./settings.js";

/** The exits' file's Retry-After: its list is the longest read, asked again sooner. */
const EXITS_RETRY_AFTER_S = SETTINGS.sitemapExitsRetryAfterS;

/** The language files read from the API, in the order the warm-up builds them. Each list reader answers null for an empty list (`placeSlugsOf`, `readMotorwayRoads`, `stationEntriesOf`, `roadEntriesOf`, `stateEntriesOf`, `fuelEntriesOf`): never an empty urlset. */
export const SITEMAP_FILE_KINDS = ["places", "motorways", "exits", "stations", "roads", "states", "fuel", "town-fuel", "town-charging"] as const;
export type SitemapFileKind = (typeof SITEMAP_FILE_KINDS)[number];

/** The kept file's key of a kind: one for all languages (`site/sitemaps.ts` `urlsetIn`). */
export const sitemapFileKey = (kind: SitemapFileKind): string => `sitemap-${kind}`;

/** The file of the towns' pages on fuel or charging, from the towns' own list: those with a known station or site. Null while the API has counted none. */
const townsWith = async (kind: EnergyKind, apiUrl: string): Promise<SitemapWritten | null> => {
  const rows = await readCatalogue(sitemapApiCache(apiUrl), "places");
  const slugs = rows === null ? null : placeSlugsOf(rows.filter((r) => (r[COUNTED_AS[kind]] ?? 0) > 0));
  return slugs === null ? null : { xml: townEnergyLangXml(kind, DEFAULT_LANG, slugs) };
};

/** Each kind's file, written in German from the list read now; null without a list. */
const WRITTEN: Readonly<Record<SitemapFileKind, (apiUrl: string) => Promise<SitemapWritten | null>>> = {
  // the API's catalogue (places of 10 000 people or more, the largest first)
  places: async (apiUrl) => {
    const rows = await readCatalogue(sitemapApiCache(apiUrl), "places");
    const slugs = rows === null ? null : placeSlugsOf(rows);
    return slugs === null ? null : { xml: placesLangXml(DEFAULT_LANG, slugs) };
  },
  // the API's motorway catalogue (GET /v1/motorways)
  motorways: async (apiUrl) => {
    const roads = await readMotorwayRoads(sitemapApiCache(apiUrl));
    return roads === null ? null : { xml: motorwaysLangXml(DEFAULT_LANG, roads) };
  },
  // the exit list the exit pages' robots read (`readExits`): a held list is answered as held (degraded)
  exits: async (apiUrl) => {
    const list = await readExits(sitemapApiCache(apiUrl));
    return list === null ? null : { xml: exitsLangXml(DEFAULT_LANG, list.register.listed), degraded: list.held };
  },
  // from the site's cache, where the station pages hold the same list (`warmStationIndex`): read once per process
  stations: async (apiUrl) => {
    const rows = await readCatalogue(siteApiCache(apiUrl), "stations");
    const list = rows === null ? null : stationEntriesOf(rows);
    return list === null ? null : { xml: stationsLangXml(DEFAULT_LANG, list) };
  },
  // the road list the road pages' robots read (`readRoads`): a held list is answered as held (degraded)
  roads: async (apiUrl) => {
    const list = await readRoads(sitemapApiCache(apiUrl));
    return list === null ? null : { xml: roadsLangXml(DEFAULT_LANG, list.entries), degraded: list.held };
  },
  states: async (apiUrl) => {
    const rows = await readCatalogue(sitemapApiCache(apiUrl), "states");
    const list = rows === null ? null : stateEntriesOf(rows);
    return list === null ? null : { xml: statesLangXml(DEFAULT_LANG, list) };
  },
  fuel: async (apiUrl) => {
    const rows = await readCatalogue(sitemapApiCache(apiUrl), "fuel");
    const list = rows === null ? null : fuelEntriesOf(rows);
    return list === null ? null : { xml: fuelLangXml(DEFAULT_LANG, list) };
  },
  "town-fuel": (apiUrl) => townsWith("fuel", apiUrl),
  "town-charging": (apiUrl) => townsWith("charging", apiUrl),
};

/**
 * The answer for `/sitemap-<kind>-<lang>.xml`: the file kept for all languages while it is fresh, else written from the
 * list read now (and kept), else the last one this process wrote (a 200 marked degraded), else the 503 with
 * `Retry-After`. Never an empty or shorter urlset.
 */
export const sitemapFile = (kind: SitemapFileKind, lang: Lang, apiUrl: string): Promise<Response> =>
  sitemapInLang(sitemapFileKey(kind), lang, () => WRITTEN[kind](apiUrl), kind === "exits" ? EXITS_RETRY_AFTER_S : SITEMAP_RETRY_AFTER_S);

/** The GET of `/sitemap-<kind>-[lang].xml`: a 404 before the API is asked for what is no language of the site. */
export const langRoute =
  (kind: SitemapFileKind) =>
  async ({ params }: { readonly params: Readonly<Record<string, string | undefined>> }): Promise<Response> => {
    const lang = params["lang"] ?? "";
    return isLang(lang) ? sitemapFile(kind, lang, readEnv().apiUrl) : new Response(null, { status: 404 });
  };
