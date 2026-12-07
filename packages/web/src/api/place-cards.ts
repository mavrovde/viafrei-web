/**
 * viafrei-api's bundled card read (`listPlaceCards`, `GET /v1/place-cards?at=&place=&city=&lang=`): every card of the
 * place page in one request, each card `{ status, answer }` where `answer` is, byte for byte, the body its own
 * operation answers the card's query with (its envelope on a 200, its problem otherwise). A failed card is a card
 * with a non-200 status inside a 200; the request fails only as a whole (its input, the key, admission).
 *
 * `PLACE_CARD_PATHS` names each card's own operation, so the site cache keeps of a card what it keeps of that
 * operation's answer (`trimSiteAnswer`), and the cards render from it as from their single reads.
 */
import type { ApiGetPath } from "./client.js";

/** The bundled card read's path. */
export const PLACE_CARDS_PATH = "/v1/place-cards" as const satisfies ApiGetPath;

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
