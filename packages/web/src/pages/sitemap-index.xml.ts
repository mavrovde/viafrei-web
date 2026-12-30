/**
 * `/sitemap-index.xml`: every sitemap of the site (`site/sitemaps.ts`), the station and road files with the newest day of
 * their lists, read from the API's catalogue (the same caches as the files'); a list not read gives its files no day.
 */
import type { APIRoute } from "astro";
import { readEnv } from "../lib/env.js";
import { siteApiCache } from "../home/from-api.js";
import { readIndexDays, sitemapApiCache } from "../lib/sitemap-api.js";
import { XML_HEADERS, indexFiles, sitemapIndexXml } from "../site/sitemaps.js";

export const GET: APIRoute = async () => {
  const env = readEnv();
  const d = await readIndexDays(sitemapApiCache(env.apiUrl), siteApiCache(env.apiUrl));
  return new Response(sitemapIndexXml(indexFiles(d.stations, d.roads)), { headers: XML_HEADERS });
};
