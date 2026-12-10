import type { APIRoute } from "astro";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";
import { motorwayAroundOn } from "../../lib/motorway-around.js";
import { motorwayNearRoute } from "../../lib/motorway-near.js";

/** POST `/fragment/motorway-near` — the motorways around the visitor's remembered place, for the motorway index (#1113). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  // no API configured: the block cannot be written
  if (env.apiUrl === undefined) return Promise.resolve(new Response(null, { status: 503, headers: { "cache-control": "no-store" } }));
  return motorwayNearRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs }, motorwayAroundOn());
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
