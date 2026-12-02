/**
 * `/sitemap-roads-<lang>.xml` (#1027): the indexable Bundes- and Landesstraße pages in one language
 * (`site/sitemaps.ts`) — a road with something in force or ended within seven days, the digest's rule. The digest not
 * answering, or answering with no road, is a 503 — never an empty urlset, which would tell an index that every road
 * page is gone.
 */
import type { APIRoute } from "astro";
import { isLang } from "../i18n/index.js";
import { fromApi, readEnv } from "../lib/env.js";
import { readCatalogue, roadEntriesOf, sitemapApiCache } from "../lib/sitemap-api.js";
import { ROAD_LIST_TIMEOUT_MS, fetchRoadList } from "../lib/road-page.js";
import { isSitemapLang, roadsLangXml } from "../site/sitemaps.js";
import { sitemapAnswer } from "../lib/sitemap-held.js";

export const GET: APIRoute = async ({ params }) => {
  const lang = params["lang"] ?? "";
  // #49: a language other than de and en has no sitemap (`SITEMAP_LANGS`)
  if (!isLang(lang) || !isSitemapLang(lang)) return new Response(null, { status: 404 });
  const env = readEnv();
  // viafrei-web#13: WEB_API_SOURCES=sitemaps reads the API's catalogue of roads
  const list = fromApi(env, "sitemaps") ? await roadsFromApi(env.apiUrl) : await fetchRoadList({ baseUrl: env.digestUrl, timeoutMs: ROAD_LIST_TIMEOUT_MS });
  // the list not answering serves the last list this process built (a 200, logged), else the 503
  return sitemapAnswer(`sitemap-roads-${lang}`, list === null || list.length === 0 ? null : roadsLangXml(lang, list), 300);
};

async function roadsFromApi(apiUrl: string): Promise<readonly { readonly id: string; readonly day: string | null }[] | null> {
  const rows = await readCatalogue(sitemapApiCache(apiUrl), "roads");
  return rows === null ? null : roadEntriesOf(rows);
}
