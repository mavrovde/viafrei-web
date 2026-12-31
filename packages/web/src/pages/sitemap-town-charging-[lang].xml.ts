/**
 * `/sitemap-town-charging-<lang>.xml`: the pages on charging in a town in one language (`site/sitemaps.ts`), of the towns the towns' own
 * file lists. No list with counts from the API keeps the last file this process built, else is a 503, never an empty urlset.
 */
import type { APIRoute } from "astro";
import { langRoute } from "../lib/sitemap-files.js";

export const GET: APIRoute = langRoute("town-charging");
