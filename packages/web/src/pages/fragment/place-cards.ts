import type { APIRoute } from "astro";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";
import { FUEL_FRAGMENT_HEADERS } from "../../lib/fuel-fragment.js";
import { placeCardsLaterRoute } from "../../lib/place-cards-later.js";

/** GET `/fragment/place-cards` — an object page's around cards, for a person's page view only (owner 2026-12-21). */
export const GET: APIRoute = ({ request }) => {
  const env = readEnv();
  return placeCardsLaterRoute(request, siteApiCache(env.apiUrl), { timeoutMs: env.placeTimeoutMs });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { ...FUEL_FRAGMENT_HEADERS, allow: "GET" } });
