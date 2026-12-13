import type { APIRoute } from "astro";
import { readEnv } from "../../lib/env.js";
import { CARD_MORE_HEADERS, cardMoreRoute } from "../../lib/card-more.js";
import { siteApiCache } from "../../home/from-api.js";

/** GET `/fragment/more` — a stop's next departures behind its fold (#938 E1), read from viafrei-api. */
export const GET: APIRoute = ({ request }) => {
  const env = readEnv();
  return cardMoreRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.tileTimeoutMs });
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { ...CARD_MORE_HEADERS, allow: "GET" } });
