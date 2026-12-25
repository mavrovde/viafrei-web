import type { APIRoute } from "astro";
import { readEnv } from "../../lib/env.js";
import { SID_HEADERS, sidRoute } from "../../lib/sid.js";
import { siteApiCache } from "../../home/from-api.js";
import { onlyMethod } from "../../shared/answers.js";

/** POST `/fragment/sid` — the SID truck-parking figures after the visitor's click on "Belegung anzeigen" (#707). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  return sidRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.tileTimeoutMs });
};
export const ALL: APIRoute = onlyMethod("POST", SID_HEADERS);
