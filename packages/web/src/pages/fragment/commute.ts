import type { APIRoute } from "astro";
import { commuteRoute } from "../../lib/commute.js";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";

/** POST `/fragment/commute` — the starred road's status card for the home (#1181 feature 4). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  // the card is cut from the API's road page, as the road page itself is written
  // no API configured: the card cannot be written
  if (env.apiUrl === undefined) return Promise.resolve(new Response(null, { status: 503, headers: { "cache-control": "no-store" } }));
  return commuteRoute(request, siteApiCache(env.apiUrl), env.placeTimeoutMs);
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
