/**
 * `/sitemap-states-<lang>.xml` (#1074): the sixteen Land pages in one language (`site/sitemaps.ts`). The digest not
 * answering, or answering anything but the sixteen, is a 503 — never an empty or a shorter urlset, which would tell an
 * index that a Land's page is gone.
 */
import type { APIRoute } from "astro";
import { langRoute } from "../lib/sitemap-files.js";

export const GET: APIRoute = langRoute("states");
