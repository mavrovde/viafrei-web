/**
 * `/sitemap.xml` (#380): every page of the map in every language it stands for itself in: a page that is a copy of the
 * German one (`i18n/original.ts`) names the German page as its original, so no list may name it as a page of its own
 * (viafrei-web#358). A page's other languages are named in its head alone (`site/sitemaps.ts`). Built from `pages.ts` and
 * `locales.ts`, so a page or a language is listed by adding it there and nowhere else. The 404 is not a page anyone
 * should be sent to and is left out.
 *
 * `lastmod` is the day that page's CONTENT last changed, per page and
 * language (`site/lastmod.ts`, from the committed `generated/lastmod.json`):
 * never the build's day, so a page whose content did not change keeps its date
 * across deploys. The News page takes its newest entry's date. A row the map
 * does not hold is left without the element rather than guessed.
 */
import type { APIRoute } from "astro";
import { PAGES, pathFor, type Lang, type PageId } from "../site/pages.js";
import { reviewedLocales } from "../i18n/locales.js";
import { isCopy } from "../i18n/original.js";
import { lastmodOf } from "../site/lastmod.js";
import { urlEntry, urlset, XML_HEADERS } from "../site/sitemaps.js";

/** The sitemap; `lastmod` is per page and language, `lastmodOf` unless a test hands another. */
export function sitemapXml(lastmod: (page: PageId, lang: Lang) => string | null = lastmodOf): string {
  const live = reviewedLocales().map((l) => l.code as Lang);
  return urlset(PAGES.filter((p) => p.id !== "404").flatMap((p) => live.filter((l) => !isCopy(p.id, l)).map((lang) => urlEntry(lang, (l) => pathFor(p.id, l), lastmod(p.id, lang)))));
}

export const GET: APIRoute = () => new Response(sitemapXml(), { headers: XML_HEADERS });
