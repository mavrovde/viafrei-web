import type { APIRoute } from "astro";
import { searchApiCache } from "../../blocks/site-search.js";
import { fromApi, readEnv } from "../../lib/env.js";
import { suggestRoute } from "../../lib/fragment-route.js";

/** POST `/fragment/suggest` — the place sheet's suggestions for what was typed (#564). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  // viafrei-web#13: WEB_API_SOURCES=search writes the digest's kinds from viafrei-api
  const api = fromApi(env, "search") ? { cache: searchApiCache(env.apiUrl) } : undefined;
  return suggestRoute(request, { baseUrl: env.digestUrl, timeoutMs: env.tileTimeoutMs }, api);
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
