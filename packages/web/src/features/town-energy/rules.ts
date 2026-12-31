/** What the pages on fuel and charging in a town differ in, and the figures they keep to. */
import { SETTINGS } from "../../lib/settings.js";
import type { EnergyCounts } from "../../lib/sitemap-api.js";
import type { EnergyKind } from "../../site/energy.js";

/** Of which count of the place catalogue a kind's towns are: a town has the page when it is above none. */
export const COUNTED_AS = { fuel: "fuelStations", charging: "chargingSites" } as const satisfies Readonly<Record<EnergyKind, keyof EnergyCounts>>;

/** The API's classes of power, whose prices are compared with one another, in the order the page shows them. */
export const POWER_CLASSES = ["ac", "dc_below_150", "from_150"] as const;
export type PowerClassKey = (typeof POWER_CLASSES)[number];
export const isPowerClass = (v: unknown): v is PowerClassKey => (POWER_CLASSES as readonly unknown[]).includes(v);

/**
 * Why the API shows a price and does not compare it, as far as the page says it. A point without a price per kWh, one of
 * no stated class and a price that cannot be right stand in no list of prices.
 */
export const NOT_COMPARED = ["tax_not_stated", "price_old", "price_date_not_stated", "fee_by_time", "fee_not_readable", "zero_not_confirmed", "other_currency"] as const;
export type NotCompared = (typeof NOT_COMPARED)[number];
export const isNotCompared = (v: unknown): v is NotCompared => (NOT_COMPARED as readonly unknown[]).includes(v);

/** The sites one list of a town's charging page reads (`WEB_TOWN_CHARGING_ROWS`): its first page and the ones behind the fold. */
export const TOWN_CHARGING_ROWS = SETTINGS.townChargingRows;
/** The towns the overview of charging links first, and those it adds of each Land. */
export const OVERVIEW_TOWNS = SETTINGS.chargingIndexTowns;
export const OVERVIEW_LAND_TOWNS = SETTINGS.chargingIndexLandTowns;
/** The stations of a town a person's list of fuel prices holds: the most the API gives of a town, without a next page. */
export const TOWN_FUEL_ROWS = 10;
