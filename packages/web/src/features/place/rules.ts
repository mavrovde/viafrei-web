/** How far and how many: what a place's cards ask for and show. */
import { CHARGING_CARD_LIMIT, CHARGING_CARD_RADIUS_M } from "../../blocks/charging-page.js";

/** The radius each card is asked in, metres (the main app's rings: 5 km near, 15 km for motorways and lorry parking). */
export const PLACE_RINGS_M = { roads: 5_000, stops: 5_000, parking: 5_000, lorry: 15_000, charging: CHARGING_CARD_RADIUS_M, nearby: 15_000, speed: 5_000 } as const;

/**
 * How many rows each card asks for. The parking, lorry and charging cards show at most `PLACE_SHOWN` of them, the
 * main app's rule (`withinRing`); speed asks the API's most (50), as the main app lists every site in its ring.
 */
export const PLACE_LIMITS = { roads: 20, stations: 5, parking: 20, lorry: 3, charging: CHARGING_CARD_LIMIT, speed: 50 } as const;

/** The rows a listing card shows (the main app's `CARD_ROWS`). */
export const PLACE_SHOWN = 3;

/** The share-alike P+R NRW database (CC BY-SA): its rows stand in a block of their own, never counted or compared with the main list's. */
export const PR_FAMILY = "park_nrw_pr";

/** The API's id of the database, and the register's (`mobilithek_` before it), which an answer may name too. */
export const PR_FAMILIES: ReadonlySet<unknown> = new Set([PR_FAMILY, `mobilithek_${PR_FAMILY}`]);

/** The disabled-badge bays' radius and rows (today's `BAY_CARD_RADIUS_M`, `BAY_CARD_ROWS`). */
export const BAY_RADIUS_M = 1_000;

export const BAY_ROWS = 3;

/** The everyday needs, each its own card, in the main app's order. */
export const NEEDS = ["groceries", "health", "money", "food", "lodging", "garage", "police", "toilets"] as const;

export type Need = (typeof NEEDS)[number];
