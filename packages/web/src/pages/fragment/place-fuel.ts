import type { APIRoute } from "astro";
import { refreshTarget } from "../../api/client.js";
import { placeFuelApiRoute } from "../../blocks/place-fuel.js";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";
import { FUEL_FRAGMENT_HEADERS } from "../../lib/fuel-fragment.js";

/** GET `/fragment/place-fuel` — a place card's fuel prices, for a person's page view only (#1065, the motorway page's M16). */
export const GET: APIRoute = ({ request }) => {
  const env = readEnv();
  // #712: a person's view asks the site door first (the same queue as the motorway layer and the island)
  return placeFuelApiRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs, refreshUrl: refreshTarget(env.apiUrl) });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { ...FUEL_FRAGMENT_HEADERS, allow: "GET" } });
