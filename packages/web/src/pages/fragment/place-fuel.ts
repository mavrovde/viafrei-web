import type { APIRoute } from "astro";
import { refreshTarget } from "../../api/client.js";
import { placeFuelApiRoute } from "../../blocks/place-fuel.js";
import { siteApiCache } from "../../home/from-api.js";
import { fromApi, readEnv } from "../../lib/env.js";
import { FUEL_FRAGMENT_HEADERS } from "../../lib/fuel-fragment.js";
import { placeFuelRoute } from "../../lib/place-fuel.js";

/** GET `/fragment/place-fuel` — a place card's fuel prices, for a person's page view only (#1065, the motorway page's M16). */
export const GET: APIRoute = ({ request, locals }) => {
  const env = readEnv();
  // viafrei-web#13: behind WEB_API_SOURCES=fuel (off by default): the area-bounded listFuelOptions, person-gated alike
  if (fromApi(env, "fuel")) return placeFuelApiRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs });
  // #712: a person's view asks the MCP site door (the same queue as the motorway layer and the island).
  return placeFuelRoute(request, { baseUrl: env.digestUrl, timeoutMs: env.placeTimeoutMs, mapPlatform: locals.mapPlatform, refreshUrl: refreshTarget(env.apiUrl) });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { ...FUEL_FRAGMENT_HEADERS, allow: "GET" } });
