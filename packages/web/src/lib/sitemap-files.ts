/**
 * The language sitemap files that read viafrei-api's lists (viafrei-web#13), built in one place so that the routes
 * (`pages/sitemap-<kind>-[lang].xml.ts`) and the boot warm-up (`sitemap-warm.ts`) build the same body the same way:
 * the list read through the sitemaps' own cache (`sitemap-api.ts`), the file written (`site/sitemaps.ts`), and the
 * answer kept as the last good body for its address, else the held one, else the 503 (`sitemap-held.ts`).
 */
import { siteApiCache } from "../home/from-api.js";
import type { Lang } from "../site/pages.js";
import { readExits } from "./exit-list.js";
import { readRoads } from "./road-list.js";
import { placeSlugsOf, readCatalogue, readMotorwayRoads, sitemapApiCache, stateEntriesOf, stationEntriesOf } from "./sitemap-api.js";
import { exitsLangXml, motorwaysLangXml, placesLangXml, roadsLangXml, stationsLangXml, statesLangXml } from "../site/sitemaps.js";
import { sitemapAnswer, SITEMAP_RETRY_AFTER_S } from "./sitemap-held.js";
import { SETTINGS } from "./settings.js";

/** The exits' file's Retry-After: its list is the longest read, asked again sooner. */
const EXITS_RETRY_AFTER_S = SETTINGS.sitemapExitsRetryAfterS;

/** The language files read from the API, in the order the warm-up builds them. Each list reader answers null for an empty list (`placeSlugsOf`, `readMotorwayRoads`, `stationEntriesOf`, `roadEntriesOf`, `stateEntriesOf`): never an empty urlset. */
export const SITEMAP_FILE_KINDS = ["places", "motorways", "exits", "stations", "roads", "states"] as const;
export type SitemapFileKind = (typeof SITEMAP_FILE_KINDS)[number];

/** The held body's key of a file: its address without the slash and the extension. */
export const sitemapFileKey = (kind: SitemapFileKind, lang: Lang): string => `sitemap-${kind}-${lang}`;

/**
 * The answer for `/sitemap-<kind>-<lang>.xml`: the file built from the list read now (and kept), else the last body
 * this process built for it (a 200 marked degraded), else the 503 with `Retry-After`. Never an empty or shorter
 * urlset. `lang` is a sitemap language (the route checks it).
 */
export async function sitemapFile(kind: SitemapFileKind, lang: Lang, apiUrl: string): Promise<Response> {
  const cache = sitemapApiCache(apiUrl);
  const key = sitemapFileKey(kind, lang);
  switch (kind) {
    case "places": {
      // the API's catalogue (places of 10 000 people or more, the largest first)
      const rows = await readCatalogue(cache, "places");
      const slugs = rows === null ? null : placeSlugsOf(rows);
      return sitemapAnswer(key, slugs === null ? null : placesLangXml(lang, slugs), SITEMAP_RETRY_AFTER_S);
    }
    case "motorways": {
      // the API's motorway catalogue (GET /v1/motorways)
      const roads = await readMotorwayRoads(cache);
      return sitemapAnswer(key, roads === null ? null : motorwaysLangXml(lang, roads), SITEMAP_RETRY_AFTER_S);
    }
    case "exits": {
      // the exit list the exit pages' robots read (`readExits`): a held list is answered as held (degraded)
      const list = await readExits(cache);
      return sitemapAnswer(key, list === null ? null : exitsLangXml(lang, list.register.listed), EXITS_RETRY_AFTER_S, list !== null && list.held);
    }
    case "stations": {
      // from the site's cache, where the station pages hold the same list (`warmStationIndex`): read once per process
      const rows = await readCatalogue(siteApiCache(apiUrl), "stations");
      const list = rows === null ? null : stationEntriesOf(rows);
      return sitemapAnswer(key, list === null ? null : stationsLangXml(lang, list), SITEMAP_RETRY_AFTER_S);
    }
    case "roads": {
      // the road list the road pages' robots read (`readRoads`): a held list is answered as held (degraded)
      const list = await readRoads(cache);
      return sitemapAnswer(key, list === null ? null : roadsLangXml(lang, list.entries), SITEMAP_RETRY_AFTER_S, list !== null && list.held);
    }
    case "states": {
      const rows = await readCatalogue(cache, "states");
      const list = rows === null ? null : stateEntriesOf(rows);
      return sitemapAnswer(key, list === null ? null : statesLangXml(lang, list), SITEMAP_RETRY_AFTER_S);
    }
  }
}
