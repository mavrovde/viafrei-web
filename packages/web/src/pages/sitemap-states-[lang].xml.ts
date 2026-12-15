/**
 * `/sitemap-states-<lang>.xml` (#1074): the sixteen Land pages in one language (`site/sitemaps.ts`). The digest not
 * answering, or answering anything but the sixteen, is a 503 — never an empty or a shorter urlset, which would tell an
 * index that a Land's page is gone.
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
  return sitemapFile("states", lang, readEnv().apiUrl);
};
