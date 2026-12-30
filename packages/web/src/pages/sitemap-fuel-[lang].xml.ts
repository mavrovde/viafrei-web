/**
 * `/sitemap-fuel-<lang>.xml`: every filling station's page in one language (`site/sitemaps.ts`), its address and the day
 * its record last changed, never a price or another datum of the station (data steward, 2026-12-29). The API not
 * answering, or answering with no station, keeps the last file this process built, else is a 503, never an empty urlset.
 */
import type { APIRoute } from "astro";
import { langRoute } from "../lib/sitemap-files.js";

export const GET: APIRoute = langRoute("fuel");
