import type { APIRoute } from "astro";
import { searchApiCache } from "../../blocks/site-search.js";
import { readEnv } from "../../lib/env.js";
import { siteSearchRoute } from "../../lib/fragment-route.js";

/** POST `/fragment/search` — the site search's suggestions for what was typed (#1111). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  return siteSearchRoute(request, { cache: searchApiCache(env.apiUrl) });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
