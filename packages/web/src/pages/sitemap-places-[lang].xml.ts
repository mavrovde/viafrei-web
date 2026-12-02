/**
 * `/sitemap-places-<lang>.xml` (#715, 2.1.13): the place pages in one language,
 * largest towns first (`site/sitemaps.ts`). The digest not answering is a 503,
 * never an empty urlset — an empty sitemap would tell an index that every place
 * page is gone.
 */
import type { APIRoute } from "astro";
import { isLang } from "../i18n/index.js";
import { fromApi, readEnv } from "../lib/env.js";
import { placeSlugsOf, readCatalogue, sitemapApiCache } from "../lib/sitemap-api.js";
import { fetchPlaceIndex } from "../lib/place.js";
import { isSitemapLang, placesLangXml } from "../site/sitemaps.js";
import { sitemapAnswer } from "../lib/sitemap-held.js";
import { INDEX_TIMEOUT_MS } from "./sitemap-places.xml.js";

export const GET: APIRoute = async ({ params }) => {
  const lang = params["lang"] ?? "";
  // #49: a language other than de and en has no sitemap (`SITEMAP_LANGS`)
  if (!isLang(lang) || !isSitemapLang(lang)) return new Response(null, { status: 404 });
  const env = readEnv();
  // viafrei-web#13: WEB_API_SOURCES=sitemaps reads the API's catalogue (places of 10 000 people or more, the largest first)
  const slugs = fromApi(env, "sitemaps") ? await placeSlugsFromApi(env.apiUrl) : ((await fetchPlaceIndex({ baseUrl: env.digestUrl, timeoutMs: INDEX_TIMEOUT_MS }))?.map((i) => i.slug) ?? null);
  // the list not answering serves the last list this process built (a 200, logged), else the 503
  return sitemapAnswer(`sitemap-places-${lang}`, slugs === null || slugs.length === 0 ? null : placesLangXml(lang, slugs), 300);
};

async function placeSlugsFromApi(apiUrl: string): Promise<readonly string[] | null> {
  const rows = await readCatalogue(sitemapApiCache(apiUrl), "places");
  return rows === null ? null : placeSlugsOf(rows);
};
