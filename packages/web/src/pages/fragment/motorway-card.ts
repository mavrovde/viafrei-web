import type { APIRoute } from "astro";
import { readEnv } from "../../lib/env.js";
import { CARD_RETRY_HEADERS, cardRetryRoute } from "../../lib/motorway-retry.js";
import { siteApiCache } from "../../home/from-api.js";
import { withinBudget } from "../../lib/page-budget.js";
import { SETTINGS } from "../../lib/settings.js";
import { onlyMethod } from "../../shared/answers.js";

/** The fragment's read deadline (`WEB_CARD_RETRY_TIMEOUT_MS`), within the request's own budget. */
const CARD_RETRY_TIMEOUT_MS = SETTINGS.cardRetryTimeoutMs;

/** GET `/fragment/motorway-card` — a motorway page's live card asked again after its read was refused (`lib/motorway-retry.ts`). */
export const GET: APIRoute = ({ request, locals }) => {
  const env = readEnv();
  // the page's own deadline: the reads are the page's, from the same API cache and limiter
  const { timeoutMs } = withinBudget({ timeoutMs: CARD_RETRY_TIMEOUT_MS }, locals.budgetEndsAt);
  return cardRetryRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs, ...(locals.budgetEndsAt === undefined ? {} : { endsAt: locals.budgetEndsAt }) });
};
export const ALL: APIRoute = onlyMethod("GET", CARD_RETRY_HEADERS);
