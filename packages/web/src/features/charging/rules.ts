/** What a charging page asks for, and how many it shows. It imports no card: they are built from it while they load. */
import { CHARGING_CARD_LIMIT, CHARGING_CARD_RADIUS_M } from "../place/rules.js";

export const CHARGING_SITE_PATH = "/v1/charging-options/{chargingId}" as const;
export const CHARGING_NEAR_PATH = "/v1/charging-options" as const;
export const CHARGING_LIST_PATH = CHARGING_NEAR_PATH;
/**
 * The charging card's query at `at`. A charging page reads its sites nearby off this same answer (`nearOf`), the one its
 * cards read: the answer lists the nearest sites first, so its rows within `ENERGY_NEAR_M`, the first
 * `ENERGY_ALTERNATIVES_SHOWN + 1` of them, are the rows a read of that radius and limit gives, and the page asks once.
 */
export const chargingCardQuery = (at: string) => ({ at, radius_m: CHARGING_CARD_RADIUS_M, limit: CHARGING_CARD_LIMIT });
/** The main app's figures: the points listed one by one, the sites nearby named, and how far they are looked for. */
export const ENERGY_POINTS_SHOWN = 60;
export const ENERGY_ALTERNATIVES_SHOWN = 3;
export const ENERGY_NEAR_M = 1_500;
/** The most live-status dots a block draws; more points are said as "+n". */
export const CHARGING_DOTS_MAX = 12;
/** How far an ended source's site yields in a list (#884): at the same distance a current source's site comes first. */
export const ENDED_SOURCE_YIELD_M = 100;
