/** The words of the place bar, chosen from values: what the pill says, and why a position did not come. */
import type { IslandLabels } from "./config.js";

/** A label with its one hole filled; the value is put in as it is (`$&` is no pattern). */
export const fillIn = (text: string, hole: string, value: string): string => text.replace(`{${hole}}`, () => value);

/**
 * The pill's name. #890: on a motorway page the road comes first. With no place (null) the home keeps naming the
 * place its radio goes back to; the motorway pill says the road alone.
 */
export const pillName = (label: string | null, road: string | undefined, back: string | undefined, choose: string): string => {
  if (road) return label ? `${road} · ${label}` : road;
  return label ?? (back || choose);
};

/**
 * #1187: how a place was found, in the same words on every page and after a reload as at the click that kept it ("use
 * my location": rounded; a pick: chosen). `how` "saved" is the kept entry's own, `kept`; undefined: no word for it.
 */
export const foundBy = (l: IslandLabels, how: string, kept: string | undefined): string | undefined => {
  const h = how === "saved" ? kept : how;
  return h === "browser" ? l.exact : h === "ip" ? l.approx : h === "manual" ? l.chosen : undefined;
};

/** The visible line after a click whose position did not come: why (by the browser's error code), and the place that stays shown. */
export const noFix = (l: IslandLabels, code: number, place: string): string =>
  fillIn(fillIn(l.geoNo, "why", code === 1 ? l.geoDenied : code === 3 ? l.geoTimeout : l.geoUnavailable), "place", place);
