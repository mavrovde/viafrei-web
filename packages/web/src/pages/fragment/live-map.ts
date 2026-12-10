import type { APIRoute } from "astro";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";
import { liveMapFigureFromApi } from "../../lib/live-map-api.js";

/** GET `/fragment/live-map?lang=<l>` — the home's live map figure, asked by its loader (#1183 part 5). */
export const GET: APIRoute = ({ request }) => {
  const env = readEnv();
  // viafrei-web#97: behind WEB_API_SOURCES=map (off by default), written from the API
  return liveMapFigureFromApi(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.tileTimeoutMs });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "GET", "cache-control": "no-store" } });
