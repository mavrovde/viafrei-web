/**
 * `/sitemap-stations-<lang>.xml` (#1041): every DB station's page in one
 * language (`site/sitemaps.ts`). The digest not answering, or answering with
 * no station, is a 503 — never an empty urlset, which would tell an index that
 * every station page is gone.
 */
import type { APIRoute } from "astro";
import { isLang } from "../i18n/index.js";
import { fromApi, readEnv } from "../lib/env.js";
import { readCatalogue, sitemapApiCache, stationEntriesOf } from "../lib/sitemap-api.js";
import { STATION_LIST_TIMEOUT_MS, fetchStationList } from "../lib/station.js";
import { isSitemapLang, stationsLangXml } from "../site/sitemaps.js";
import { sitemapAnswer } from "../lib/sitemap-held.js";

export const GET: APIRoute = async ({ params }) => {
  const lang = params["lang"] ?? "";
  // #49: a language other than de and en has no sitemap (`SITEMAP_LANGS`)
  if (!isLang(lang) || !isSitemapLang(lang)) return new Response(null, { status: 404 });
  const env = readEnv();
  // viafrei-web#13: WEB_API_SOURCES=sitemaps reads the API's catalogue of stations
  const list = fromApi(env, "sitemaps") ? await stationsFromApi(env.apiUrl) : await fetchStationList({ baseUrl: env.digestUrl, timeoutMs: STATION_LIST_TIMEOUT_MS });
  // the list not answering serves the last list this process built (a 200, logged), else the 503
  return sitemapAnswer(`sitemap-stations-${lang}`, list === null || list.length === 0 ? null : stationsLangXml(lang, list), 300);
};

async function stationsFromApi(apiUrl: string): Promise<readonly { readonly slug: string; readonly day: string | null }[] | null> {
  const rows = await readCatalogue(sitemapApiCache(apiUrl), "stations");
  return rows === null ? null : stationEntriesOf(rows);
}
