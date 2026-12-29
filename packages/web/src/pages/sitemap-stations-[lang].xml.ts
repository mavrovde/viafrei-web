/**
 * `/sitemap-stations-<lang>.xml` (#1041): every DB station's page in one
 * language (`site/sitemaps.ts`). The digest not answering, or answering with
 * no station, is a 503 — never an empty urlset, which would tell an index that
 * every station page is gone.
 */
import type { APIRoute } from "astro";
import { langRoute } from "../lib/sitemap-files.js";

export const GET: APIRoute = langRoute("stations");
