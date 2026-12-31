import type { APIRoute } from "astro";
import { refreshTarget } from "../../api/client.js";
import { placeFuelApiRoute } from "../../blocks/place-fuel-route.js";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";
import { FUEL_FRAGMENT_HEADERS } from "../../lib/fuel-fragment.js";
import { keyOfTown } from "../../lib/place-catalogue.js";
import { sitemapApiCache } from "../../lib/sitemap-api.js";
import { onlyMethod } from "../../shared/answers.js";

/** GET `/fragment/place-fuel` — a place card's fuel prices, for a person's page view only (#1065, the motorway page's M16). */
export const GET: APIRoute = ({ request }) => {
  const env = readEnv();
  // #712: a person's view asks the site door first (the same queue as the motorway layer and the island)
  return placeFuelApiRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs, refreshUrl: refreshTarget(env.apiUrl), agsOf: (slug) => keyOfTown(sitemapApiCache(env.apiUrl), slug, env.placeTimeoutMs) });
};
export const ALL: APIRoute = onlyMethod("GET", FUEL_FRAGMENT_HEADERS);
