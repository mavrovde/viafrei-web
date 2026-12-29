/**
 * `/sitemap-roads-<lang>.xml` (#1027): the indexable Bundes- and Landesstraße pages in one language
 * (`site/sitemaps.ts`) — the lasting roads, the list the pages' robots read too (`lib/road-list.ts`). The API not
 * answering, or answering with no lasting road, keeps the last file this process built, else is a 503 — never an empty urlset, which
 * would tell an index that every road page is gone.
 */
import type { APIRoute } from "astro";
import { langRoute } from "../lib/sitemap-files.js";

export const GET: APIRoute = langRoute("roads");
