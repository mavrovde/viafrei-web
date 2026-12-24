/**
 * viafrei-api's bundled card read (`listPlaceCards`, `GET /v1/place-cards?at=&place=&city=&lang=`, since its 2.9.0): every card of the
 * place page in one request, each card `{ status, answer }` where `answer` is the body its own operation answers
 * the card's query with, the same JSON, compacted (its envelope on a 200, its problem otherwise). A failed card is a card
 * with a non-200 status inside a 200; the request fails only as a whole (its input, the key, admission).
 *
 * `PLACE_CARD_PATHS` names each card's own operation, so the site cache keeps of a card what it keeps of that
 * operation's answer (`trimSiteAnswer`), and the cards render from it as from their single reads.
 */
import type { ApiEnvelope, ApiGetPath } from "./client.js";

/** The bundled card read's path. */
export const PLACE_CARDS_PATH = "/v1/place-cards" as const satisfies ApiGetPath;

/**
 * The parameter that tells the API how long the caller waits for the bundle, ms (viafrei-api 2.22.0): at that time it answers with the cards
 * that are ready, each other one as its own failure inside the 200. `minMs` and `maxMs`: the bounds
 * the API answers inside by its default settings (its document admits 100, its run time refuses under 200 with a 400). It
 * is no part of the question, so no part of the cache's key.
 */
export const PLACE_CARDS_DEADLINE = { param: "time_budget_ms", minMs: 200, maxMs: 2000 } as const;
/** The API's problem of a card that was not ready in the time told (`deadline-exhausted`). */
const CARD_CUT = "/deadline-exhausted";

/** Each card of the bundle and the operation whose answer it carries (the contract's `PlaceCardsData`). */
export const PLACE_CARD_PATHS = {
  roads: "/v1/road-conditions",
  weather: "/v1/weather-risk",
  parking: "/v1/parking-options",
  lorryParks: "/v1/parking-options",
  restAreas: "/v1/parking-options",
  charging: "/v1/charging-options",
  nearby: "/v1/nearby",
  stops: "/v1/stop-boards",
  speed: "/v1/speed-cameras",
  bays: "/v1/parking-bays",
  rules: "/v1/driving-rules",
  neighbours: "/v1/places/{placeId}/neighbours",
} as const satisfies Readonly<Record<string, ApiGetPath>>;
export type PlaceCardKey = keyof typeof PLACE_CARD_PATHS;

/**
 * The cards of the bundle an API may not offer: the city's measured traffic (`listCityTraffic`), the road context
 * (`listRoadContext`) and the coaches (`listCoachDepartures`). The site reads them from the bundle alone and asks none of
 * their operations, so it names no path of theirs; a bundle without one is an API that does not offer it (`offersCard`).
 */
export const NEW_PLACE_CARDS = ["cityTraffic", "roadContext", "coaches"] as const;
export type NewPlaceCardKey = (typeof NEW_PLACE_CARDS)[number];

const isObj = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === "object" && v !== null && !Array.isArray(v);
/** The cards of a bundle that answered (status 200, an envelope), by name: what the site cache keeps as each card's last good answer. */
export function answeredCards(envelope: ApiEnvelope<unknown>): Readonly<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  if (!isObj(envelope.data)) return out;
  for (const [k, c] of Object.entries(envelope.data)) if (isObj(c) && c["status"] === 200 && isObj(c["answer"])) out[k] = c;
  return out;
}

/**
 * Whether the bundle offers one of the `NEW_PLACE_CARDS`: not when it does not name it, nor when the card answers that the
 * operation is switched off (404) or not the key's to read (401, 403). Such a card is absent, not failed.
 */
export function offersCard(data: unknown, k: NewPlaceCardKey): boolean {
  const c = isObj(data) ? data[k] : undefined;
  return isObj(c) && ![401, 403, 404].includes(Number(c["status"]));
}

/** Whether a card of the bundle is missing for the deadline alone: the answer is then one caller's, never kept for another. */
export function cardsCut(envelope: ApiEnvelope<unknown>): boolean {
  if (!isObj(envelope.data)) return false;
  return Object.values(envelope.data).some((c) => isObj(c) && c["status"] !== 200 && isObj(c["answer"]) && typeof c["answer"]["type"] === "string" && c["answer"]["type"].endsWith(CARD_CUT));
}
