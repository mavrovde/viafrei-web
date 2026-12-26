/**
 * The travel mode of a departure (Fernverkehr, Regionalverkehr, S-Bahn, U-Bahn, Straßenbahn, Bus, Ersatzverkehr): one
 * national rule over the GTFS route type, the line and the category the API answers, so the page and the assistant
 * name a departure with the same word.
 */

/** The travel modes a traveller recognises on a station board, in the board's order. */
export const TRAVEL_MODES = ["long", "regional", "sbahn", "subway", "tram", "bus", "sev"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];
export const isTravelMode = (m: string): m is TravelMode => (TRAVEL_MODES as readonly string[]).includes(m);

/** The long-distance products a line or a category names. */
const LONG_NAME = /^(?:ICE|ICD|IC|EC|ECE|EN|NJ|RJ|RJX|FLX|TGV)(?:\s?\d|$)/u;
/** An S-Bahn line's name ("S 1", "S11"); a Schnellbus "SB66" is no S-Bahn. */
const SBAHN_NAME = /^S\s?\d/u;
const RAIL_LINE_NAME = /^(?:S|RE|RB|IRE|ICE|IC|EC|ECE|RJ|RJX|NJ|EN|FLX|MEX|TGV)\s?\d/u;
const REPLACEMENT_WORD = /(?:^|[^A-Za-z])(?:SEV(?:[^A-Za-z]|$)|Ersatz|Schienenersatz)/iu;
const EV_LINE = /^EV\s?\d/u;

/** The GTFS bus route types. */
const isBusRouteType = (t: number): boolean => t === 3 || t === 11 || (t >= 200 && t <= 209) || (t >= 700 && t <= 716) || t === 800;
const isRailType = (t: number): boolean => t === 2 || (t >= 100 && t <= 117);

export type TravelModeInput = { readonly routeType: number | null; readonly line: string | null; readonly category: string | null };

/** A rail replacement bus: route type 714, an SEV/EV category, a bus named like a train or named a replacement. */
export function isReplacementBus(r: TravelModeInput): boolean {
  if (r.routeType === 714) return true;
  const category = (r.category ?? "").trim().toUpperCase();
  if (category === "SEV" || category === "EV") return true;
  const name = (r.line ?? "").trim().replace(/^Bus\s+/u, "");
  const bus = category === "BUS" || (r.routeType !== null && isBusRouteType(r.routeType));
  // a row known to be something else (a train's category, a tram's route type) is not made a bus by a word in its line
  const otherwise = (category !== "" && category !== "BUS") || (r.routeType !== null && !isBusRouteType(r.routeType));
  if (!otherwise && (REPLACEMENT_WORD.test(name) || EV_LINE.test(name))) return true;
  return bus && RAIL_LINE_NAME.test(name);
}

/** The travel mode a GTFS route type names (a rail type read with the line's name). */
function modeOfRouteType(t: number, line: string): TravelMode {
  if (t === 1 || (t >= 400 && t <= 405)) return "subway";
  if (t === 0 || (t >= 900 && t <= 906)) return "tram";
  if (isBusRouteType(t)) return "bus";
  if (t === 101 || t === 102 || t === 105) return "long";
  if (t === 109) return "sbahn";
  if (!isRailType(t)) return "regional";
  if ((t === 2 || t === 100 || t === 103) && LONG_NAME.test(line)) return "long";
  return SBAHN_NAME.test(line) ? "sbahn" : "regional";
}

/** The travel mode the category and the line's name say, where no route type is known. */
function modeOfNames(cat: string, line: string): TravelMode {
  if (cat === "BUS") return "bus";
  if (cat === "S" || SBAHN_NAME.test(line)) return "sbahn";
  if (LONG_NAME.test(cat) || LONG_NAME.test(line)) return "long";
  if (cat === "U" || /^U\s?\d/u.test(line)) return "subway";
  if (cat === "STR" || cat === "TRAM") return "tram";
  return "regional";
}

/** A departure's travel mode: the route type first, the line and the category where the type says no more. */
export function travelModeOf(r: TravelModeInput): TravelMode {
  if (isReplacementBus(r)) return "sev";
  const line = (r.line ?? "").trim();
  return r.routeType === null ? modeOfNames((r.category ?? "").trim().toUpperCase(), line) : modeOfRouteType(r.routeType, line);
}
