import type { APIRoute } from "astro";
import { roadFuelRoute } from "../../blocks/road-fuel.js";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";
import { FUEL_FRAGMENT_HEADERS } from "../../lib/fuel-fragment.js";
import { onlyMethod } from "../../shared/answers.js";

/** GET `/fragment/road-fuel`: the filling stations at a road, without prices, for a person's page view only (`lib/road-fuel.ts`). */
export const GET: APIRoute = ({ request }) => {
  const env = readEnv();
  return roadFuelRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs });
};
export const ALL: APIRoute = onlyMethod("GET", FUEL_FRAGMENT_HEADERS);
