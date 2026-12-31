/** How far and how many: what a place's cards ask for and show. It imports no card and no block: they are built from it while they load. */
import { SETTINGS } from "../../lib/settings.js";

/** The charging card of the cards around a point: its ring and its rows (the main app's 5 km and five). */
export const CHARGING_CARD_RADIUS_M = SETTINGS.chargingCardRadiusM;
export const CHARGING_CARD_LIMIT = SETTINGS.chargingCardLimit;

/** The radius each card is asked in, metres (the main app's rings: 5 km near, 15 km for motorways and lorry parking). */
export const PLACE_RINGS_M = { roads: 5_000, stops: 5_000, parking: 5_000, lorry: 15_000, charging: CHARGING_CARD_RADIUS_M, nearby: 15_000, speed: 5_000 } as const;

/**
 * How many rows each card asks for. The parking, lorry and charging cards show at most `PLACE_SHOWN` of them, the
 * main app's rule (`withinRing`); speed asks the API's most (50), as the main app lists every site in its ring.
 */
export const PLACE_LIMITS = { roads: 20, stations: 5, parking: 20, lorry: 3, charging: CHARGING_CARD_LIMIT, speed: 50 } as const;
/** How many days ahead the road messages around a point are asked for: what holds now, and what begins within the coming day. */
export const ROADS_AHEAD_DAYS = 1;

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
