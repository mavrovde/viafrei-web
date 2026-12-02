import type { APIRoute } from "astro";
import { searchApiCache } from "../../blocks/site-search.js";
import { fromApi, readEnv } from "../../lib/env.js";
import { siteSearchRoute } from "../../lib/fragment-route.js";

/** POST `/fragment/search` — the site search's suggestions for what was typed (#1111). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  // viafrei-web#13: WEB_API_SOURCES=search writes the digest's kinds from viafrei-api
  const api = fromApi(env, "search") ? { cache: searchApiCache(env.apiUrl) } : undefined;
  return siteSearchRoute(request, { baseUrl: env.digestUrl, timeoutMs: env.tileTimeoutMs }, api);
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
