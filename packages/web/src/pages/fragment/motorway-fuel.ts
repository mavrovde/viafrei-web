import type { APIRoute } from "astro";
import { refreshTarget } from "../../api/client.js";
import { motorwayFuelApiRoute } from "../../blocks/motorway-fuel.js";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";
import { MOTORWAY_FUEL_HEADERS } from "../../lib/motorway-fuel.js";

/** GET `/fragment/motorway-fuel` — a motorway page's fuel prices, for a person viewing the page only (#716, steward M16; PF2 since 2026-10-26). */
export const GET: APIRoute = ({ request }) => {
  const env = readEnv();
  // the layer from viafrei-api's listMotorwayFuelOptions, person-gated
  // #712: a stretch with no current price asks the site door about its anchor
  return motorwayFuelApiRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs, refreshUrl: refreshTarget(env.apiUrl) });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { ...MOTORWAY_FUEL_HEADERS, allow: "GET" } });
