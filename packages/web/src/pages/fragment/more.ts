import type { APIRoute } from "astro";
import { readEnv } from "../../lib/env.js";
import { CARD_MORE_HEADERS, cardMoreRoute } from "../../lib/card-more.js";
import { siteApiCache } from "../../home/from-api.js";
import { onlyMethod } from "../../shared/answers.js";

/** GET `/fragment/more` — a stop's next departures behind its fold (#938 E1), read from viafrei-api. */
export const GET: APIRoute = ({ request, locals }) => {
  const env = readEnv();
  // the request's deadline (review of #200): a step's chained reads (a motorway card's conditions pages) share it
  return cardMoreRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.tileTimeoutMs, ...(locals.budgetEndsAt === undefined ? {} : { endsAt: locals.budgetEndsAt }) });
};
export const ALL: APIRoute = onlyMethod("GET", CARD_MORE_HEADERS);
