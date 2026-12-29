/**
 * `/sitemap-places-<lang>.xml` (#715, 2.1.13): the place pages in one language,
 * largest towns first (`site/sitemaps.ts`). The digest not answering is a 503,
 * never an empty urlset — an empty sitemap would tell an index that every place
 * page is gone.
 */
import type { APIRoute } from "astro";
import { langRoute } from "../lib/sitemap-files.js";

export const GET: APIRoute = langRoute("places");
