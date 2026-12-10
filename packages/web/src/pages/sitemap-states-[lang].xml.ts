/**
 * `/sitemap-states-<lang>.xml` (#1074): the sixteen Land pages in one language (`site/sitemaps.ts`). The digest not
 * answering, or answering anything but the sixteen, is a 503 — never an empty or a shorter urlset, which would tell an
 * index that a Land's page is gone.
 */
import type { APIRoute } from "astro";
import { isLang } from "../i18n/index.js";
import { readEnv } from "../lib/env.js";
import { readCatalogue, sitemapApiCache, stateEntriesOf } from "../lib/sitemap-api.js";
import { isSitemapLang, statesLangXml } from "../site/sitemaps.js";
import { sitemapAnswer } from "../lib/sitemap-held.js";

export const GET: APIRoute = async ({ params }) => {
  const lang = params["lang"] ?? "";
  // #49: a language other than de and en has no sitemap (`SITEMAP_LANGS`)
  if (!isLang(lang) || !isSitemapLang(lang)) return new Response(null, { status: 404 });
  const env = readEnv();
  // viafrei-web#13: WEB_API_SOURCES=sitemaps reads the API's catalogue of the sixteen
  const list = await statesFromApi(env.apiUrl);
  // the list not answering serves the last list this process built (a 200, logged), else the 503
  return sitemapAnswer(`sitemap-states-${lang}`, list === null ? null : statesLangXml(lang, list), 300);
};

async function statesFromApi(apiUrl: string): Promise<readonly { readonly slug: string; readonly day: string | null }[] | null> {
  const rows = await readCatalogue(sitemapApiCache(apiUrl), "states");
  return rows === null ? null : stateEntriesOf(rows);
}
