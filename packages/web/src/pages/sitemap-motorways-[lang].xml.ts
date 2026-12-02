/**
 * `/sitemap-motorways-<lang>.xml` (#715, 2.1.13): every motorway page of the
 * register in one language, natural order (`site/sitemaps.ts`). A 503 when the
 * digest does not answer, never an empty urlset.
 */
import type { APIRoute } from "astro";
import { isLang } from "../i18n/index.js";
import { fromApi, readEnv } from "../lib/env.js";
import { readMotorwayRoads, sitemapApiCache } from "../lib/sitemap-api.js";
import { fetchMotorwayList } from "../lib/motorway.js";
import { isSitemapLang, motorwaysLangXml } from "../site/sitemaps.js";
import { sitemapAnswer } from "../lib/sitemap-held.js";
import { INDEX_TIMEOUT_MS } from "./sitemap-places.xml.js";

export const GET: APIRoute = async ({ params }) => {
  const lang = params["lang"] ?? "";
  // #49: a language other than de and en has no sitemap (`SITEMAP_LANGS`)
  if (!isLang(lang) || !isSitemapLang(lang)) return new Response(null, { status: 404 });
  const env = readEnv();
  // viafrei-web#13: WEB_API_SOURCES=sitemaps reads the API's motorway catalogue (GET /v1/motorways)
  const roads = fromApi(env, "sitemaps") ? await readMotorwayRoads(sitemapApiCache(env.apiUrl)) : await fetchMotorwayList({ baseUrl: env.digestUrl, timeoutMs: INDEX_TIMEOUT_MS });
  // the list not answering serves the last list this process built (a 200, logged), else the 503
  return sitemapAnswer(`sitemap-motorways-${lang}`, roads === null || roads.length === 0 ? null : motorwaysLangXml(lang, roads), 300);
};
