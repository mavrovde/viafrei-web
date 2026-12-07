/**
 * What the site cache keeps of an answer (`createApiCache`'s `trim`, the site cache's): the answer less the parts no
 * renderer of the site reads, so its heap budget holds more of the answers pages re-read. Only parts proven unread
 * are dropped (`test/site-api-budget.test.ts` holds the proof: no source, `.ts` or `.astro`, reads them, and the
 * charging and state pages render the same from the trimmed answer as from the whole one). Every row of `data`, every row field and every credit is kept.
 *
 * - every answer: its `links` (no renderer follows one), and `meta.query` and `meta.terms` (the API's echo of the
 *   request and its terms text: no renderer reads either; the site prints its own terms);
 * - `/v1/road-conditions` and `/v1/states/{state}/road-conditions`: `data.sight`, the API's per-family coverage list (no
 *   card or page reads it; the motorway page's police coverage is another operation's `policeSight`);
 * - `/v1/weather-risk`: `data.roadForecast` to its first `ROAD_FORECAST_READ` stations, the ones the place card's
 *   slippery look-ahead reads (it reads no further);
 * - `/v1/place-cards`: each card that answered (status 200) as its own operation's answer is trimmed (`PLACE_CARD_PATHS`),
 *   a failed card's problem as it came.
 */
import type { ApiEnvelope, ApiGetPath } from "./client.js";
import { PLACE_CARD_PATHS, PLACE_CARDS_PATH, type PlaceCardKey } from "./place-cards.js";

/** How many stations the slippery look-ahead reads (today's `ROAD_FORECAST_READ`): the place card's, and all that is kept. */
export const ROAD_FORECAST_READ = 2;
/** The answer's parts no renderer reads, on every answer. */
export const UNREAD_META: readonly string[] = ["query", "terms"];
/** The data parts no renderer reads, by path. */
export const UNREAD_DATA: Readonly<Partial<Record<ApiGetPath, readonly string[]>>> = {
  "/v1/road-conditions": ["sight"],
  "/v1/states/{state}/road-conditions": ["sight"],
};

const isObj = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === "object" && v !== null && !Array.isArray(v);
const without = (o: Readonly<Record<string, unknown>>, keys: readonly string[]): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (!keys.includes(k)) out[k] = v;
  return out;
};

/** The site cache's trim: `e` less what no renderer reads (a new envelope; `e` is not changed). */
export function trimSiteAnswer(path: ApiGetPath, e: ApiEnvelope<unknown>): ApiEnvelope<unknown> {
  let data: unknown = e.data;
  const unread = UNREAD_DATA[path];
  if (unread !== undefined && isObj(data)) data = without(data, unread);
  if (path === PLACE_CARDS_PATH && isObj(data)) {
    const cards: Record<string, unknown> = {};
    for (const [k, c] of Object.entries(data)) {
      const own = Object.hasOwn(PLACE_CARD_PATHS, k) ? PLACE_CARD_PATHS[k as PlaceCardKey] : undefined;
      const answer = isObj(c) ? c["answer"] : undefined;
      cards[k] = own !== undefined && isObj(c) && c["status"] === 200 && isObj(answer) ? { ...c, answer: trimSiteAnswer(own, answer as ApiEnvelope<unknown>) } : c;
    }
    data = cards;
  }
  if (path === "/v1/weather-risk" && isObj(data) && Array.isArray(data["roadForecast"])) {
    data = { ...data, roadForecast: data["roadForecast"].filter(isObj).slice(0, ROAD_FORECAST_READ) };
  }
  return { data, ...(e.meta === undefined ? {} : { meta: without(e.meta, UNREAD_META) }) };
}
