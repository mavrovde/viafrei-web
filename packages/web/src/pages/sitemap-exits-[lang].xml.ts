/**
 * `/sitemap-exits-<lang>.xml` (#1025, 2.4.1): the exit pages that name themselves as their canonical, in one language,
 * from the motorway register (`lib/exit-list.ts`). A 503 while the register cannot answer (a failure), never an empty urlset: an empty sitemap would tell an index that every exit page had gone.
 * Retry-After 180: the list's first read after a boot (2.4.1 review S1). A 503 WITH a Retry-After
 * is what the deploy's IndexNow step and `scripts/search-submit.mjs` read as "not ready": skipped and named, never a
 * failure that holds back the other sitemaps.
 */
import type { APIRoute } from "astro";
import { isLang } from "../i18n/index.js";
import { readEnv } from "../lib/env.js";
import { sitemapFile } from "../lib/sitemap-files.js";
import { isSitemapLang } from "../site/sitemaps.js";

export const GET: APIRoute = ({ params }) => {
  const lang = params["lang"] ?? "";
  // #49: a language other than de and en has no sitemap (`SITEMAP_LANGS`)
  if (!isLang(lang) || !isSitemapLang(lang)) return new Response(null, { status: 404 });
  // viafrei-web#13: the file from the API's list; the list not answering serves the last body this process built
  // (a 200, logged), else the 503 (`lib/sitemap-files.ts`, which the boot warm-up builds with too)
  return sitemapFile("exits", lang, readEnv().apiUrl);
};
