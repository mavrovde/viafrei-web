/** A charging site as the API answers it, and the states of its points. */
import { type Prices, pricesOf } from "../../blocks/charging-prices.js";
import { arr, isObj, num, objOf, str } from "../../shared/json.js";
import { type Rule, ruleOf } from "../facts/rule.js";
import { type Connector, connectorsOf } from "./plugs.js";

/** A point's state as the page judges it: free only for a current `available`; reserved is taken; anything else unknown. */
export type PointState = "available" | "occupied" | "out_of_order" | "stale" | "unknown";
export type Point = { readonly state: PointState; readonly at: Date | null; readonly maxKw: number | null; readonly plugs: readonly Connector[]; readonly published: boolean; /** `ChargePoint.prices`: null where the operator publishes none. */ readonly prices: Prices | null };
export type Tally = { readonly available: number; readonly occupied: number; readonly out_of_order: number; readonly stale: number; readonly unknown: number };

export type Site = {
  readonly id: string;
  readonly slug: string | null;
  readonly name: string | null;
  readonly operator: string | null;
  readonly lat: number | null;
  readonly lon: number | null;
  readonly street: string | null;
  readonly number: string | null;
  readonly postcode: string | null;
  readonly city: string | null;
  readonly points: readonly Point[];
  /** `ChargingSite.terms.open247`: open around the clock, as the register states its hours; false where nothing says so. */
  readonly wholeDay: boolean;
  /** The answer's row, whose facts (`features/facts`) stand under it. */
  readonly row: Readonly<Record<string, unknown>>;
  readonly family: string;
  /** `ChargingSite.bay`: the on-street bay sensors beside the charger, when any report. */
  readonly bay: BayTally | null;
  /** `ChargingSite.sourceEnded`: the publisher ended the row's source; its last publication, when known. */
  readonly ended: { readonly lastBodyAt: Date | null } | null;
  /** `ChargingSite.sourceVersion`: when the site's own data (not its live status) was published, as its source states it. */
  readonly published: string | null;
};
/** The bay sensors beside a charger (the main app's `BayTally`): a bay with no current reading is unknown, never free. */
export type BayTally = { readonly sensors: number; readonly free: number; readonly occupied: number; readonly unknown: number; readonly asOf: Date | null };
/** The Ladesäulenregister's family: a monthly file, never a live feed; its rows carry the register marker. */
export const REGISTER_FAMILY = "bnetza_lsr";

const dateOf = (v: unknown): Date | null => {
  const t = str(v);
  return t === null || Number.isNaN(Date.parse(t)) ? null : new Date(t);
};
function bayOf(v: unknown): BayTally | null {
  if (!isObj(v)) return null;
  const sensors = num(v["sensors"]);
  const free = num(v["free"]);
  const occupied = num(v["occupied"]);
  const unknown = num(v["unknown"]);
  if (sensors === null || sensors < 1 || free === null || occupied === null || unknown === null) return null;
  return { sensors, free, occupied, unknown, asOf: dateOf(v["asOf"]) };
}
function endedOf(v: unknown): { readonly lastBodyAt: Date | null } | null {
  return isObj(v) ? { lastBodyAt: dateOf(v["lastPublishedAt"]) } : null;
}

/** A point's state by the API's word; any other word is "unknown". */
const POINT_STATES: ReadonlyMap<unknown, PointState> = new Map<unknown, PointState>([
  ["available", "available"],
  ["occupied", "occupied"],
  ["reserved", "occupied"],
  ["out_of_order", "out_of_order"],
  ["stale", "stale"],
]);
const stateOf = (v: unknown): PointState => POINT_STATES.get(v) ?? "unknown";

/** The site of an answer; null when it names no site (no id or family, a malformed point list). */
export function siteOf(data: unknown): Site | null {
  if (!isObj(data)) return null;
  const id = str(data["id"]);
  const family = str(data["sourceFamily"]);
  if (id === null || family === null || !Array.isArray(data["chargePoints"])) return null;
  const place = isObj(data["place"]) ? data["place"] : {};
  const own = isObj(data["address"]) ? data["address"] : null;
  const a = own ?? (isObj(place["address"]) ? place["address"] : {});
  const loc = isObj(data["location"]) ? data["location"] : {};
  const points = data["chargePoints"].filter(isObj).map((p): Point => {
    const av = isObj(p["availability"]) ? p["availability"] : null;
    const at = av === null ? null : str(av["observedAt"]);
    const types = arr(p["connectors"]).flatMap((c) => (isObj(c) && typeof c["type"] === "string" ? [c["type"]] : []));
    return { state: stateOf(av?.["state"]), at: at === null || Number.isNaN(Date.parse(at)) ? null : new Date(at), maxKw: num(p["maxPowerKw"]), plugs: connectorsOf(types), published: av !== null, prices: pricesOf(p["prices"], p["furtherFee"]) };
  });
  return { id, slug: str(data["slug"]), name: str(data["name"]), operator: str(data["operator"]), lat: num(loc["lat"]), lon: num(loc["lon"]), street: str(a["street"]), number: str(a["number"]), postcode: str(a["postcode"]), city: str(a["city"]), points, wholeDay: isObj(data["terms"]) && data["terms"]["open247"] === true, row: data, family, bay: bayOf(data["bay"]), ended: endedOf(data["sourceEnded"]), published: str(data["sourceVersion"]) };
}

export function tallyOf(points: readonly Point[]): Tally {
  const t = { available: 0, occupied: 0, out_of_order: 0, stale: 0, unknown: 0 };
  for (const p of points) t[p.state] += 1;
  return t;
}

/** The highest power any point of the site states, kW; null when none does. */
export function maxPowerOf(s: Pick<Site, "points">): number | null {
  const powers = s.points.flatMap((p) => (p.maxKw !== null && p.maxKw > 0 ? [p.maxKw] : []));
  return powers.length === 0 ? null : Math.max(...powers);
}
/** The plugs of the site's points, each once. */
export const plugsOf = (s: Pick<Site, "points">): readonly Connector[] => [...new Set(s.points.flatMap((p) => p.plugs))];
/** How many points a feed states a current state of (free, taken or out of order). */
export const currentOf = (t: Tally): number => t.available + t.occupied + t.out_of_order;

/** Whom it is for: customers alone where its register says so; a site with restricted access whose rule nobody states has one we do not know. */
export const ruleOfSite = (x: Readonly<Record<string, unknown>>): Rule => ruleOf({ whoMayPark: objOf(x["terms"])?.["public"] === false ? ["customers"] : x["access"] === "restricted" ? ["restricted"] : undefined });
