/** A departure as the boards read it from the API's answer. */
import { int, isObj, str } from "../../shared/json.js";
import { type LineColour, lineColourOf } from "./line-badge.js";
import { type TravelMode, travelModeOf } from "./travel-mode.js";

/** One departure as the board writes it. */
export type Departure = {
  readonly aimed: Date;
  readonly delayMin: number | null;
  readonly cancelled: boolean;
  /** A live feed spoke for it; otherwise its time is the timetable's. */
  readonly live: boolean;
  readonly noForecast: boolean;
  readonly line: string | null;
  /** A long-distance train by its kind and number ("ICE 377"), where the answer states both and its line does not say the kind. */
  readonly train?: string;
  readonly destination: string | null;
  readonly platform: string | null;
  readonly travel: TravelMode;
  /** The route's own colour when the answer carries one that a badge's text reaches 4.5:1 on (`lineColourOf`); else null. */
  readonly colour?: LineColour | null;
};

/**
 * The fields of a departure that carry its route's colours (GTFS `route_color`, `route_text_color`; the API's Release B,
 * "#RRGGBB" or null, the key always present). Null, or an answer before that release, keeps the mode's token, as now.
 */
const LINE_COLOUR_FIELD = "lineColor";
const LINE_TEXT_COLOUR_FIELD = "lineTextColor";

/**
 * A long-distance train as its passengers call it, "ICE 377": the timetable gives its line a bare number, which names no
 * train, and the train's number filled up with zeros. Null for a line that says its kind itself ("FLX10"), for another
 * mode, and while the answer states no kind or no number (viafrei-api before 2.42).
 */
function trainOf(x: Readonly<Record<string, unknown>>, line: string | null, travel: TravelMode): string | null {
  const number = str(x["trainNumber"])?.replace(/^0+/u, "") ?? "";
  const category = str(x["category"]);
  return travel !== "long" || category === null || number === "" || /^\p{L}.*\d/u.test(line ?? "") ? null : `${category} ${number}`;
}

/** What a board writes as a departure's line: the train's name, else the line as published; null for none. */
export const lineOf = (d: Pick<Departure, "line" | "train">): string | null => d.train ?? d.line;

/** A departure of the API's answer (`Departure` of the contract), or null when it names no planned time. */
export function departureOf(x: unknown): Departure | null {
  if (!isObj(x)) return null;
  const at = str(x["plannedAt"]);
  const aimed = at === null ? Number.NaN : Date.parse(at);
  if (Number.isNaN(aimed)) return null;
  const line = str(x["line"]);
  const travel = travelModeOf({ routeType: int(x["routeType"]), line, category: str(x["category"]) });
  const train = trainOf(x, line, travel);
  return {
    aimed: new Date(aimed),
    delayMin: int(x["delayMin"]),
    cancelled: x["cancelled"] === true,
    live: x["realtime"] === true,
    noForecast: x["noForecast"] === true,
    line,
    ...(train === null ? {} : { train }),
    destination: str(x["destination"]),
    platform: str(x["platform"]),
    travel,
    colour: lineColourOf(x[LINE_COLOUR_FIELD], x[LINE_TEXT_COLOUR_FIELD]),
  };
}

/** The departures of an answer's list, those that do not hold left out. */
export const departuresOf = (v: unknown): readonly Departure[] => (Array.isArray(v) ? v.map(departureOf).filter((d): d is Departure => d !== null) : []);
