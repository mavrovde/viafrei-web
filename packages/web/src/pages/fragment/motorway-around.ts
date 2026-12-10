import type { APIRoute } from "astro";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";
import { motorwayAroundRoute } from "../../lib/motorway-around.js";

/** POST `/fragment/motorway-around` — what is around the visitor's rounded cell on one motorway, for the location island (#890). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  return motorwayAroundRoute(request, { api: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
