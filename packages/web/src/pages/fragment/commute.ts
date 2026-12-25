import type { APIRoute } from "astro";
import { commuteRoute } from "../../lib/commute.js";
import { siteApiCache } from "../../home/from-api.js";
import { readEnv } from "../../lib/env.js";
import { onlyMethod } from "../../shared/answers.js";

/** POST `/fragment/commute` — the starred road's status card for the home (#1181 feature 4). */
export const POST: APIRoute = ({ request }) => {
  const env = readEnv();
  // the card is cut from the API's road page, as the road page itself is written
  return commuteRoute(request, siteApiCache(env.apiUrl), env.placeTimeoutMs);
};
export const ALL: APIRoute = onlyMethod("POST");
