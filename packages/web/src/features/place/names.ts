/**
 * The names of a place's cards, in the order of the topic filter's boxes. A name of its own file without imports, because
 * the usage events are a browser's script: it may know the names and must not carry the cards.
 *
 * `lifts` stands in no register: a station page's card, whose name old addresses and stored choices of a place still carry.
 */
export const PLACE_CARD_NAMES = ["stations", "fuel", "parking", "roads", "motorways", "lorry", "charging", "warnings", "groceries", "health", "money", "food", "lodging", "garage", "police", "toilets", "neighbours", "lifts", "speed"] as const;
/** The one name without a card in the register. */
export const STATION_CARD_NAME = "lifts" satisfies (typeof PLACE_CARD_NAMES)[number];
