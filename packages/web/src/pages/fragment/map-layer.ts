import type { APIRoute } from "astro";
import { siteApiCache } from "../../home/from-api.js";
import { fromApi, readEnv } from "../../lib/env.js";
import { mapLayerFromApi } from "../../lib/live-map-api.js";
import { mapLayerRoute } from "../../lib/live-map.js";

/** GET `/fragment/map-layer?l=rail|kreise|sa&lang=<l>` — the live map's rail and weather geometry and its CC BY-SA layer (#1183). */
export const GET: APIRoute = ({ request }) => {
  const env = readEnv();
  // viafrei-web#97: behind WEB_API_SOURCES=map, the rail and Kreis layers from the API and the site's assets, and the
  // CC BY-SA delay layer (`l=sa`) from its own API layer (`getMapRailDelays`), kept apart
  if (fromApi(env, "map")) return mapLayerFromApi(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.tileTimeoutMs });
  return mapLayerRoute(request, { baseUrl: env.digestUrl, timeoutMs: env.tileTimeoutMs });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "GET", "cache-control": "no-store" } });
