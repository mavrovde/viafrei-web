/**
 * `/sitemap-motorways-<lang>.xml` (#715, 2.1.13): every motorway page of the
 * register in one language, natural order (`site/sitemaps.ts`). A 503 when the
 * API does not answer, never an empty urlset.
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
  return sitemapFile("motorways", lang, readEnv().apiUrl);
};
