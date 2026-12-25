import type { APIRoute } from "astro";
import { refreshTarget } from "../../api/client.js";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";
import { sitemapApiCache } from "../../lib/sitemap-api.js";
import { PLACE_FRAGMENT_HEADERS, placeRoute } from "../../lib/fragment-route.js";
import { onlyMethod } from "../../shared/answers.js";

/** POST `/fragment/place` — the cards of one area key, for the location island (#564). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  return placeRoute(request, { timeoutMs: env.placeTimeoutMs, refreshUrl: refreshTarget(env.apiUrl) }, { cache: siteApiCache(env.apiUrl), index: sitemapApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs });
};
export const ALL: APIRoute = onlyMethod("POST", PLACE_FRAGMENT_HEADERS);
