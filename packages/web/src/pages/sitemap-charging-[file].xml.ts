/**
 * `/sitemap-charging-<lang>.xml` and its parts `/sitemap-charging-<lang>-<n>.xml` (owner 2026-12-21): every charging site page in every language.
 * The kind file is always an index of its numbered urlset parts; the rule is `site/sitemaps.ts`, the reads
 * `lib/sitemap-parts.ts`. A list not given serves the last body this process built (a 200, logged), else the 503 with
 * Retry-After; never an empty urlset.
 */
import type { APIRoute } from "astro";
import { partedRoute } from "../lib/sitemap-parts.js";

export const GET: APIRoute = partedRoute("charging");
