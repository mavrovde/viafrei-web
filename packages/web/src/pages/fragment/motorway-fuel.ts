import type { APIRoute } from "astro";
import { refreshTarget } from "../../api/client.js";
import { PENDING_GET_OPERATIONS } from "../../api/pending-operations.js";
import { motorwayFuelApiRoute } from "../../blocks/motorway-fuel.js";
import { siteApiCache } from "../../home/from-api.js";
import { fromApi, readEnv } from "../../lib/env.js";
import { MOTORWAY_FUEL_HEADERS, motorwayFuelRoute } from "../../lib/motorway-fuel.js";

/** GET `/fragment/motorway-fuel` — a motorway page's fuel prices, for a person viewing the page only (#716, steward M16; PF2 since 2026-10-26). */
export const GET: APIRoute = ({ request, locals }) => {
  const env = readEnv();
  // WEB_API_SOURCES=motorway: the layer from viafrei-api's listMotorwayFuelOptions, person-gated alike, once the API
  // serves it (while it is only proposed the layer stays the digest's, so the group can be on before it ships)
  if (fromApi(env, "motorway") && !Object.hasOwn(PENDING_GET_OPERATIONS, "/v1/motorways/{road}/fuel-options")) return motorwayFuelApiRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs });
  // #712: a person's view of an empty layer asks the MCP site door (the same queue as the place card).
  return motorwayFuelRoute(request, { baseUrl: env.digestUrl, timeoutMs: env.placeTimeoutMs, mapPlatform: locals.mapPlatform, refreshUrl: refreshTarget(env.apiUrl) });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { ...MOTORWAY_FUEL_HEADERS, allow: "GET" } });
