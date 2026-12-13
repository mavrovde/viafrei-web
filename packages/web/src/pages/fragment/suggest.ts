import type { APIRoute } from "astro";
import { searchApiCache } from "../../blocks/site-search.js";
import { readEnv } from "../../lib/env.js";
import { suggestRoute } from "../../lib/fragment-route.js";

/** POST `/fragment/suggest` — the place sheet's suggestions for what was typed (#564). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  return suggestRoute(request, { cache: searchApiCache(env.apiUrl) });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
