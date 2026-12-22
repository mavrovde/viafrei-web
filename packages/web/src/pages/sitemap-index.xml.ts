/**
 * `/sitemap-index.xml` (#715, 2.1.13): every sitemap of the site with its real lastmod (`site/sitemaps.ts`). Since
 * #1025 the exit files' lastmod is the newest day of the exit register, read with the sitemaps' deadline; a register
 * that does not answer leaves them the exit template's day; the station files' (#1041) likewise from the station list.
 * Since #49 it names the indexable languages' files only (de, en: `SITEMAP_LANGS` in `site/sitemaps.ts`). Since the owner's
 * order of 2026-12-21 it names every PART of the charging, fuel and stop files directly (`lib/sitemap-parts.ts`), never
 * their kind indexes: an index may not nest another. A kind whose total this process never read is left out until it is.
 */
import type { APIRoute } from "astro";
import { readEnv } from "../lib/env.js";
import { siteApiCache } from "../home/from-api.js";
import { readIndexDays, sitemapApiCache } from "../lib/sitemap-api.js";
import { allPartFiles } from "../lib/sitemap-parts.js";
import { XML_HEADERS, indexFiles, sitemapIndexXml } from "../site/sitemaps.js";

export const GET: APIRoute = async () => {
  const env = readEnv();
  // viafrei-web#13: dates the files from the API's catalogue (the same cache as the files')
  const [d, parts] = await Promise.all([readIndexDays(sitemapApiCache(env.apiUrl), siteApiCache(env.apiUrl)), allPartFiles(env.apiUrl)]);
  return new Response(sitemapIndexXml([...indexFiles(d.exits, d.stations, d.roads, d.states), ...parts]), { headers: XML_HEADERS });
};
