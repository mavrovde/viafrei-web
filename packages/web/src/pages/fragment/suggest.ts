import type { APIRoute } from "astro";
import { searchApiCache } from "../../features/search/store.js";
import { readEnv } from "../../lib/env.js";
import { suggestRoute } from "../../lib/fragment-route.js";
import { onlyMethod } from "../../shared/answers.js";

/** POST `/fragment/suggest` — the place sheet's suggestions for what was typed (#564). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  return suggestRoute(request, { cache: searchApiCache(env.apiUrl) });
};
export const ALL: APIRoute = onlyMethod("POST");
