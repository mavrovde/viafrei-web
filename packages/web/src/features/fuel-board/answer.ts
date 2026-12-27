/** The answer's shape: checked whole before anything of it is shown. A board whose shape does not hold is no board. */
import { metaOf, type NowMeta } from "../../shared/answer-meta.js";
import { isCount, isInstant, isObj } from "../../shared/json.js";
import { isPlaceSlug } from "../../site/places.js";
import { FUEL_BOARD_PER_LAND, GRADES, isGrade } from "./rules.js";
import type { BoardLand, BoardStation, BoardSummary, BoardTown, FuelBoard, SummaryCheapest, SummaryGrade } from "./types.js";

const strOrNull = (x: unknown): x is string | null => x === null || typeof x === "string";
const PRICE = /^\d{1,2}\.\d{1,3}$/u;
const priceOrNull = (x: unknown): x is string | null => x === null || (typeof x === "string" && PRICE.test(x));

function townOf(x: unknown): BoardTown | null | undefined {
  if (x === null) return null;
  if (!isObj(x) || typeof x["ags"] !== "string" || typeof x["name"] !== "string") return undefined;
  const slug = x["slug"];
  return { ags: x["ags"], name: x["name"], slug: typeof slug === "string" && isPlaceSlug(slug) ? slug : null };
}

function stationOf(x: unknown): BoardStation | null {
  if (!isObj(x)) return null;
  const words = ["brand", "name", "street", "houseNo", "postcode", "city"] as const;
  if (!words.every((k) => strOrNull(x[k]))) return null;
  const town = townOf(x["town"]);
  const p = x["prices"];
  if (town === undefined || !isObj(p) || !GRADES.every((g) => priceOrNull(p[g])) || !isInstant(x["observedAt"]) || typeof x["current"] !== "boolean") return null;
  return {
    brand: x["brand"] as string | null,
    name: x["name"] as string | null,
    street: x["street"] as string | null,
    houseNo: x["houseNo"] as string | null,
    postcode: x["postcode"] as string | null,
    city: x["city"] as string | null,
    town,
    prices: { diesel: p["diesel"] as string | null, e10: p["e10"] as string | null, e5: p["e5"] as string | null },
    observedAt: x["observedAt"],
    current: x["current"],
  };
}

function landOf(x: unknown): BoardLand | null {
  if (!isObj(x) || typeof x["ags"] !== "string" || typeof x["name"] !== "string" || typeof x["nameEn"] !== "string" || !isCount(x["heldCount"]) || !Array.isArray(x["stations"])) return null;
  const stations = x["stations"].map(stationOf);
  if (stations.length > FUEL_BOARD_PER_LAND || stations.some((s) => s === null)) return null;
  return { ags: x["ags"], name: x["name"], nameEn: x["nameEn"], heldCount: x["heldCount"], stations: stations as BoardStation[] };
}

const CHEAPEST_WORDS = ["stationName", "brand", "street", "houseNo", "postcode", "city", "land"] as const;
function cheapestOf(x: unknown): SummaryCheapest | null | undefined {
  if (x === null) return null;
  if (!isObj(x) || typeof x["price"] !== "string" || !PRICE.test(x["price"]) || !CHEAPEST_WORDS.every((k) => strOrNull(x[k])) || !isInstant(x["observedAt"])) return undefined;
  const town = townOf(x["town"]);
  const w = (k: (typeof CHEAPEST_WORDS)[number]): string | null => x[k] as string | null;
  return town === undefined
    ? undefined
    : { price: x["price"], stationName: w("stationName"), brand: w("brand"), street: w("street"), houseNo: w("houseNo"), postcode: w("postcode"), city: w("city"), town, land: w("land"), observedAt: x["observedAt"] };
}

/** The sample's instants: both, or neither (a sample with no observation in it); undefined when they do not hold together. */
function sampleSpanOf(x: Record<string, unknown>): { readonly from: string | null; readonly to: string | null } | undefined {
  const from = x["sampleFrom"];
  const to = x["sampleTo"];
  if (from === null && to === null) return { from: null, to: null };
  return isInstant(from) && isInstant(to) ? { from, to } : undefined;
}

function summaryOf(x: unknown): BoardSummary | null | undefined {
  if (x === null || x === undefined) return null;
  if (!isObj(x) || !Array.isArray(x["grades"]) || !isCount(x["sampleStations"]) || !isCount(x["windowSeconds"]) || typeof x["qualifier"] !== "string") return undefined;
  const sample = sampleSpanOf(x);
  if (sample === undefined) return undefined;
  const grades: SummaryGrade[] = [];
  for (const g of x["grades"]) {
    if (!isObj(g) || !isGrade(g["grade"]) || !priceOrNull(g["median"]) || typeof g["label"] !== "string" || typeof g["unit"] !== "string" || !(g["newestPriceAt"] === null || isInstant(g["newestPriceAt"]))) return undefined;
    const cheapest = cheapestOf(g["cheapest"]);
    if (cheapest === undefined) return undefined;
    grades.push({ grade: g["grade"], label: g["label"], unit: g["unit"], cheapest, median: g["median"], newestPriceAt: g["newestPriceAt"] });
  }
  return { grades, sampleStations: x["sampleStations"], sampleFrom: sample.from, sampleTo: sample.to, windowSeconds: x["windowSeconds"], qualifier: x["qualifier"] };
}

/**
 * The board's meta as every other answer's: its structured lines are `meta.credits` (`meta.attribution` stays the two
 * plain lines, as in 2.9.0), its one note `meta.notes.purpose`, the MTS-K's, verbatim. Null when any of them does not hold.
 */
function boardMetaOf(m: unknown): NowMeta | null {
  if (!isObj(m) || !Array.isArray(m["attribution"]) || !m["attribution"].every((x) => typeof x === "string")) return null;
  const notes = m["notes"];
  if (!isObj(notes)) return null;
  // metaOf holds the rest: the credits a list of lines, the note a string
  // the board sends no split of notes by family: its one note is the prices'
  return metaOf({ ...m, attribution: m["credits"], notes: { condition: [], purpose: [notes["purpose"]] }, notesByFamily: undefined });
}

/** The answer as the board renders it, or null when its shape does not hold (then nothing of it is shown). */
export function fuelBoardOf(envelope: unknown): FuelBoard | null {
  if (!isObj(envelope) || !isObj(envelope["data"])) return null;
  const d = envelope["data"];
  const meta = boardMetaOf(envelope["meta"]);
  if (meta === null || !Array.isArray(d["lands"]) || !isCount(d["unplacedCount"]) || !isCount(d["windowSeconds"]) || !isCount(d["heldSeconds"])) return null;
  const lands = d["lands"].map(landOf);
  if (lands.some((l) => l === null)) return null;
  const summary = summaryOf(d["summary"]);
  if (summary === undefined) return null;
  return { lands: lands as BoardLand[], unplacedCount: d["unplacedCount"], windowSeconds: d["windowSeconds"], heldSeconds: d["heldSeconds"], summary, meta };
}
