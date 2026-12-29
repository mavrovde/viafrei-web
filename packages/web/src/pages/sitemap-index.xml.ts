/**
 * `/sitemap-index.xml` (#715, 2.1.13): every sitemap of the site with its real lastmod (`site/sitemaps.ts`). Since
 * #1041 the station files' lastmod is the newest day of the station list, read with the sitemaps' deadline.
 * It names every language's files (`SITEMAP_LANGS` in `site/sitemaps.ts`). Since the owner's
 * order of 2026-12-21 it names every PART of the charging, fuel and stop files directly (`lib/sitemap-parts.ts`), never
 * their kind indexes: an index may not nest another. While a kind's total was never read the answer
 * is the last index this process built, else the 503 with `Retry-After` (`lib/sitemap-held.ts`): never a shorter index.
 */
import type { APIRoute } from "astro";
import { readEnv } from "../lib/env.js";
import { siteApiCache } from "../home/from-api.js";
import { readIndexDays, sitemapApiCache } from "../lib/sitemap-api.js";
import { allPartFiles } from "../lib/sitemap-parts.js";
import { sitemapAnswer } from "../lib/sitemap-held.js";
import { SITEMAP_INDEX, indexFiles, sitemapIndexXml } from "../site/sitemaps.js";

export const GET: APIRoute = async () => {
  const env = readEnv();
  // viafrei-web#13: dates the files from the API's catalogue (the same cache as the files')
  const [d, parts] = await Promise.all([readIndexDays(sitemapApiCache(env.apiUrl), siteApiCache(env.apiUrl)), allPartFiles(env.apiUrl)]);
  return sitemapAnswer(SITEMAP_INDEX, parts === null ? null : sitemapIndexXml([...indexFiles(d.stations, d.roads), ...parts]));
};
