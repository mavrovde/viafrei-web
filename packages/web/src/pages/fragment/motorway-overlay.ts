import type { APIRoute } from "astro";
import { siteApiCache } from "../../home/from-api.js";
import { fromApi, readEnv } from "../../lib/env.js";
import { motorwayOverlayFromApi } from "../../lib/live-map-api.js";
import { motorwayOverlayRoute } from "../../lib/live-map.js";

/** GET `/fragment/motorway-overlay` — the live map's states now or at a past hour of today (#1183). */
export const GET: APIRoute = ({ request }) => {
  const env = readEnv();
  // viafrei-web#97: behind WEB_API_SOURCES=map (off by default), written from the API
  if (fromApi(env, "map")) return motorwayOverlayFromApi(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.tileTimeoutMs });
  return motorwayOverlayRoute(request, { baseUrl: env.digestUrl, timeoutMs: env.tileTimeoutMs });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "GET", "cache-control": "no-store" } });
