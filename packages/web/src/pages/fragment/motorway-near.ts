import type { APIRoute } from "astro";
import { siteApiCache } from "../../home/from-api.js";
import { fromApi, readEnv } from "../../lib/env.js";
import { motorwayAroundOn } from "../../lib/motorway-around.js";
import { motorwayNearRoute } from "../../lib/motorway-near.js";

/** POST `/fragment/motorway-near` — the motorways around the visitor's remembered place, for the motorway index (#1113). */
export const POST: APIRoute = ({ request, locals }) => {
  const env = readEnv();
  // WEB_API_SOURCES=motorway: a position or a place page's slug is read from the API (an ags: key stays the digest's)
  const api = fromApi(env, "motorway") ? { cache: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs } : undefined;
  return motorwayNearRoute(request, { baseUrl: env.digestUrl, timeoutMs: env.placeTimeoutMs, mapPlatform: locals.mapPlatform }, motorwayAroundOn(), api);
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
