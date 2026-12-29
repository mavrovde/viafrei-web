/**
 * `/sitemap-motorways-<lang>.xml` (#715, 2.1.13): every motorway page of the
 * register in one language, natural order (`site/sitemaps.ts`). A 503 when the
 * API does not answer, never an empty urlset.
 */
import type { APIRoute } from "astro";
import { langRoute } from "../lib/sitemap-files.js";

export const GET: APIRoute = langRoute("motorways");
