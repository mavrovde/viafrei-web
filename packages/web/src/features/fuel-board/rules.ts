/** The fuel board's fixed facts: its address, its bounds, its grades in their order. */
import { SETTINGS } from "../../lib/settings.js";

export const FUEL_BOARD_PATH = "/v1/fuel/board" as const;
/** The answer's bound on each Land's stations (`FuelBoardLand.stations`, maxItems 3): the note states it. */
export const FUEL_BOARD_PER_LAND = 3;
/** A price older than this is no longer fresh (the digest's `DEFAULT_STALE_AFTER.fuel`): its row is dated as older. */
export const FUEL_STALE_AFTER_S = SETTINGS.fuelStaleAfterS;
/** The family whose line names the Länder (the BKG's administrative units). */
export const GAZETTEER_FAMILY = "bkg_gvisys";
/** Where a station's name links: its town's page, at the fuel card (the digest's `FUEL_CARD_ANCHOR`). */
export const FUEL_CARD_ANCHOR = "pcard-fuel";
/** A price younger than this is said to be of just now. */
export const JUST_NOW_S = 45;

/**
 * The three grades, in the order the digest's register read printed them (`order by pr.code`), with the label and unit
 * the register seeds for them: the German page prints the label, every other its own words (`fuelWords`).
 */
export const BOARD_GRADES = [
  { code: "diesel", label: "Diesel", unit: "EUR/l" },
  { code: "e10", label: "Super E10", unit: "EUR/l" },
  { code: "e5", label: "Super E5", unit: "EUR/l" },
] as const;
export type Grade = (typeof BOARD_GRADES)[number]["code"];
export const GRADES: readonly string[] = BOARD_GRADES.map((g) => g.code);
export const isGrade = (x: unknown): x is Grade => typeof x === "string" && GRADES.includes(x);
/** The German page writes the euro sign; keyed by the register's unit. */
export const FUEL_UNIT_DE: Readonly<Record<string, string>> = { "EUR/l": "€/l", "EUR/kg": "€/kg" };
