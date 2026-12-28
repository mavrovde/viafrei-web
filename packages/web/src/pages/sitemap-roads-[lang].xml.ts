/**
 * `/sitemap-roads-<lang>.xml` (#1027): the indexable Bundes- and Landesstraße pages in one language
 * (`site/sitemaps.ts`) — the lasting roads, the list the pages' robots read too (`lib/road-list.ts`). The API not
 * answering, or answering with no lasting road, keeps the last file this process built, else is a 503 — never an empty urlset, which
 * would tell an index that every road page is gone.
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
  return sitemapFile("roads", lang, readEnv().apiUrl);
};
