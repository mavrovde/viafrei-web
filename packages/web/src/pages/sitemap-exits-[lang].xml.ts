/**
 * `/sitemap-exits-<lang>.xml` (#1025, 2.4.1): the exit pages that name themselves as their canonical, in one language,
 * from the motorway register (`lib/exit-list.ts`). A 503 while the register cannot answer (a failure), never an empty urlset: an empty sitemap would tell an index that every exit page had gone.
 * Retry-After 180: the list's first read after a boot (2.4.1 review S1). A 503 WITH a Retry-After
 * is what the deploy's IndexNow step and `scripts/search-submit.mjs` read as "not ready": skipped and named, never a
 * failure that holds back the other sitemaps.
 */
import type { APIRoute } from "astro";
import { langRoute } from "../lib/sitemap-files.js";

export const GET: APIRoute = langRoute("exits");
