import type { APIRoute } from "astro";
import { readEnv } from "../../lib/env.js";
import { siteApiCache } from "../../home/from-api.js";
import { stationNearRoute } from "../../lib/station-near.js";
import { onlyMethod } from "../../shared/answers.js";

/** POST `/fragment/station-near` — the stations nearest the visitor's remembered place, for the station index (#1182). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  return stationNearRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs });
};
export const ALL: APIRoute = onlyMethod("POST", { "cache-control": "private, no-store", vary: "X-Forwarded-For" });
