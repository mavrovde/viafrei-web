import type { APIRoute } from "astro";
import { readEnv } from "../../lib/env.js";
import { sitemapApiCache } from "../../lib/sitemap-api.js";
import { CARD_REFRESH_HEADERS, cardRefreshRoute } from "../../lib/card-refresh.js";
import { siteApiCache } from "../../home/from-api.js";
import { onlyMethod } from "../../shared/answers.js";

/** GET `/fragment/card` — one card refreshed in place (#939), re-read from viafrei-api, revalidated by its hash. */
export const GET: APIRoute = ({ request }) => {
  const env = readEnv();
  // every card waits a tile's deadline, the reads its page makes (from the same API cache)
  return cardRefreshRoute(request, { cache: siteApiCache(env.apiUrl), towns: sitemapApiCache(env.apiUrl), timeoutMs: env.tileTimeoutMs });
};
export const ALL: APIRoute = onlyMethod("GET", CARD_REFRESH_HEADERS);
