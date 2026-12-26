import type { APIRoute } from "astro";
import { searchApiCache } from "../../features/search/store.js";
import { readEnv } from "../../lib/env.js";
import { siteSearchRoute } from "../../lib/fragment-route.js";
import { onlyMethod } from "../../shared/answers.js";

/** POST `/fragment/search` — the site search's suggestions for what was typed (#1111). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  return siteSearchRoute(request, { cache: searchApiCache(env.apiUrl) });
};
export const ALL: APIRoute = onlyMethod("POST");
