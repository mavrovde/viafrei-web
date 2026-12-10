import type { APIRoute } from "astro";
import { refreshTarget } from "../../api/client.js";
import { fuelStationApiRoute } from "../../blocks/fuel-page.js";
import { siteApiCache } from "../../home/from-api.js";
import { fromApi, readEnv } from "../../lib/env.js";
import { FUEL_FRAGMENT_HEADERS } from "../../lib/fuel-fragment.js";
import { fuelStationRoute } from "../../lib/fuel-station.js";

/** GET `/fragment/fuel-station` — one fuel station's prices, for a person's page view only (#1076, the place card's #1065 rule). */
export const GET: APIRoute = ({ request, locals }) => {
  const env = readEnv();
  // WEB_API_SOURCES=fuel: the station by its slug from viafrei-api, person-gated alike
  if (fromApi(env, "fuel")) return fuelStationApiRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs });
  return fuelStationRoute(request, { baseUrl: env.digestUrl, timeoutMs: env.placeTimeoutMs, mapPlatform: locals.mapPlatform, refreshUrl: refreshTarget(env.apiUrl) });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { ...FUEL_FRAGMENT_HEADERS, allow: "GET" } });
