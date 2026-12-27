import type { APIRoute } from "astro";
import { searchApiCache } from "../../features/search/store.js";
import { readEnv } from "../../lib/env.js";
import { stationSuggestRoute } from "../../lib/fragment-route.js";
import { onlyMethod } from "../../shared/answers.js";

/** POST `/fragment/station-suggest` — the station search's suggestions for what was typed (2.4.6). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  return stationSuggestRoute(request, { cache: searchApiCache(env.apiUrl) });
};
export const ALL: APIRoute = onlyMethod("POST");
