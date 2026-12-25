import type { APIRoute } from "astro";
import { exampleFuelRoute } from "../../blocks/example-fuel.js";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";
import { FUEL_FRAGMENT_HEADERS } from "../../lib/fuel-fragment.js";
import { onlyMethod } from "../../shared/answers.js";

/**
 * GET `/fragment/example-fuel` — a public fuel example card's live answer (owner decision 2026-12-02), for a person's
 * view only: the area-bounded `listFuelOptions` under the Tankerkönig ruling, never in a document (`blocks/example-fuel.ts`).
 */
export const GET: APIRoute = ({ request }) => {
  const env = readEnv();
  return exampleFuelRoute(request, { cache: env.apiUrl === undefined ? null : siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs });
};
export const ALL: APIRoute = onlyMethod("GET", FUEL_FRAGMENT_HEADERS);
