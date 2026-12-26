/** The road's junctions and the reports placed on them, as every part of a motorway page reads them. */
import type { RoadJunction } from "../../blocks/motorway-first.js";
import { motorwayExitPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { exitSlug } from "../../site/slug.js";
import type { Situation } from "../situation/situation.js";

/** A report of the conditions, with the card it is listed in (`closures`, `jams`, `roadworks`, `warnings`) and its row's anchor. */
export type PlacedReport = { readonly s: Situation & { readonly kind: string }; readonly card: "closures" | "jams" | "roadworks" | "warnings"; readonly anchor: string };

/** The junction's own name without the register's type word ("AS Pocking" → "Pocking"), the form a report is placed by. */
export const bareName = (n: string): string => n.replace(/^(?:AS|AK|AD|AD\.|AK\.)\s+/u, "").trim();

/** The exit page of a junction, as the route's strip links it. */
export const exitHref = (lang: Lang, road: string, j: RoadJunction): string => motorwayExitPath(lang, road, exitSlug({ no: j.number, name: bareName(j.name) }));

/**
 * The road's schematic length (today's `lengthHtml`): the kilometre viafrei-api states for its last junction, walked
 * along the Location Code List's chains from the start of the first (`MotorwayExit.km`); null when fewer than two
 * junctions carry one or it is no length.
 */
export function roadLengthKm(junctions: readonly Pick<RoadJunction, "km">[]): number | null {
  const kms = junctions.flatMap((j) => (typeof j.km === "number" && Number.isFinite(j.km) ? [j.km] : []));
  const whole = kms.length < 2 ? 0 : Math.max(...kms);
  return whole > 0 ? whole : null;
}

export type RoadCounts = { readonly closures: number; readonly roadworks: number; readonly jams: number };
