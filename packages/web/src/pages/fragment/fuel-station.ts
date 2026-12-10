import type { APIRoute } from "astro";
import { fuelStationApiRoute } from "../../blocks/fuel-page.js";
import { refreshTarget } from "../../api/client.js";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";
import { FUEL_FRAGMENT_HEADERS } from "../../lib/fuel-fragment.js";

/** GET `/fragment/fuel-station` — one fuel station's prices, for a person's page view only (#1076, the place card's #1065 rule). */
export const GET: APIRoute = ({ request }) => {
  const env = readEnv();
  // WEB_API_SOURCES=fuel: the station by its slug from viafrei-api, person-gated alike
  return fuelStationApiRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs, refreshUrl: refreshTarget(env.apiUrl) });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { ...FUEL_FRAGMENT_HEADERS, allow: "GET" } });
