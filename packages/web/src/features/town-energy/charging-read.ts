/**
 * The charging sites of a town, as few reads as they need. The first asks the strongest sites: it carries the figures of
 * the whole town (`meta.area`) and, in a town with no more sites than one list holds, every site. Then, side by side, the
 * nearest where they are not all here already, and the cheapest of each class of power with a price: at most five reads.
 */
import type { ApiCache } from "../../api/cache.js";
import { apiLangOf } from "../../api/client.js";
import { type BlockRead, blockReadOf } from "../../blocks/common.js";
import { isCount, isObj, num, objs, str, strs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { isPowerClass, POWER_CLASSES, type PowerClassKey, TOWN_CHARGING_ROWS } from "./rules.js";

const PATH = "/v1/charging-options";

/** The lowest price of a class the API compares, EUR per kWh with VAT and a fee per charge in it. */
type Lowest = { readonly perKwh: number; /** VAT is added to it by the API, not stated in it by the operator. */ readonly vatAddedByUs: boolean; readonly updatedAt: string; readonly sourceFamily: string };
/** The prices of a class of power in the town: its points, those with a price, those whose price is compared. */
export type ClassPrices = { readonly powerClass: PowerClassKey; readonly points: number; readonly priced: number; readonly ranked: number; readonly lowest: Lowest | null };
/** The figures of the whole town (`meta.area`). */
export type TownArea = {
  readonly sites: number;
  readonly points: number;
  readonly maxPowerKw: number | null;
  readonly openAroundTheClock: number;
  readonly sourceFamilies: readonly string[];
  /** Sites near the town are in no town's figures, for their address names none that can be confirmed. */
  readonly leavesOut: boolean;
  readonly prices: readonly ClassPrices[];
  /** What prices are compared by: the charge a fee per charge is spread over, the VAT added to a net price, the oldest price. */
  readonly comparison: { readonly kwh: number; readonly vatPercent: number; readonly maxAgeDays: number };
};

export type TownCharging = {
  readonly area: TownArea;
  /** The strongest sites first; the whole town when `whole`. */
  readonly strongest: BlockRead;
  readonly whole: boolean;
  /** The nearest to the town's centre; absent when `strongest` holds every site, null when the read failed. */
  readonly nearest?: BlockRead | null;
  /** The cheapest of each class with a price, in the page's order; null where the read failed. */
  readonly cheapest: readonly { readonly prices: ClassPrices; readonly read: BlockRead | null }[];
};

function lowestOf(v: unknown): Lowest | null {
  if (!isObj(v)) return null;
  const [perKwh, updatedAt, sourceFamily] = [num(v["perKwh"]), str(v["updatedAt"]), str(v["sourceFamily"])];
  return perKwh === null || updatedAt === null || Number.isNaN(Date.parse(updatedAt)) || sourceFamily === null ? null : { perKwh, vatAddedByUs: v["vatAddedByUs"] === true, updatedAt, sourceFamily };
}

function classPricesOf(v: Readonly<Record<string, unknown>>): readonly ClassPrices[] {
  const { powerClass, points, priced, ranked } = v;
  return isPowerClass(powerClass) && isCount(points) && isCount(priced) && isCount(ranked) ? [{ powerClass, points, priced, ranked, lowest: lowestOf(v["lowest"]) }] : [];
}

/** The town's figures of an answer; null for an answer without them. */
export function areaOf(meta: unknown): TownArea | null {
  const a = isObj(meta) ? meta["area"] : null;
  const c = isObj(a) ? a["comparison"] : null;
  if (!isObj(a) || !isObj(c)) return null;
  const { sites, points, openAroundTheClock } = a;
  const [kwh, vatPercent, maxAgeDays] = [num(c["kwh"]), num(c["vatPercent"]), num(c["maxAgeDays"])];
  if (!isCount(sites) || !isCount(points) || !isCount(openAroundTheClock) || kwh === null || vatPercent === null || maxAgeDays === null) return null;
  const prices = objs(a["prices"]).flatMap(classPricesOf);
  return {
    sites,
    points,
    openAroundTheClock,
    maxPowerKw: num(a["maxPowerKw"]),
    sourceFamilies: strs(a["sourceFamilies"]),
    leavesOut: strs(a["leavesOut"]).includes("no_town_confirmed"),
    prices: POWER_CLASSES.flatMap((k) => prices.filter((p) => p.powerClass === k)),
    comparison: { kwh, vatPercent, maxAgeDays },
  };
}

type Asked = { readonly cache: ApiCache; readonly timeoutMs: number };
type Order = { readonly sort: "power" | "distance" } | { readonly sort: "price"; readonly power_class: PowerClassKey };

async function listOf(o: Asked, lang: Lang, ags: string, order: Order, first: boolean): Promise<{ readonly read: BlockRead; readonly area: TownArea | null } | null> {
  const answer = await o.cache.get<unknown>(PATH, { ags, limit: TOWN_CHARGING_ROWS, ...order }, { apiLang: apiLangOf(lang), timeoutMs: o.timeoutMs, ...(first ? { first: true } : {}) });
  const read = blockReadOf(PATH, answer);
  return read === null || !Array.isArray(read.data) ? null : { read, area: areaOf((answer as { readonly envelope: { readonly meta?: unknown } }).envelope.meta) };
}

/** The town's charging; null when its figures did not come. */
export async function readTownCharging(o: Asked, lang: Lang, ags: string): Promise<TownCharging | null> {
  const endsAt = Date.now() + o.timeoutMs;
  const first = await listOf(o, lang, ags, { sort: "power" }, true);
  if (first === null || first.area === null) return null;
  const { read: strongest, area } = first;
  const whole = objs(strongest.data).length >= area.sites;
  // the lists of the page get what is left of its time
  const left = { ...o, timeoutMs: Math.max(1, endsAt - Date.now()) };
  const more = async (order: Order): Promise<BlockRead | null> => (await listOf(left, lang, ags, order, false))?.read ?? null;
  const [nearest, cheapest] = await Promise.all([
    whole ? undefined : more({ sort: "distance" }),
    Promise.all(area.prices.filter((p) => p.priced > 0).map(async (prices) => ({ prices, read: await more({ sort: "price", power_class: prices.powerClass }) }))),
  ]);
  return { area, strongest, whole, ...(nearest === undefined ? {} : { nearest }), cheapest };
}

/** Whether every list the page needs came: whoever keeps a page gets none with a hole in it. */
export const cameWhole = (t: TownCharging): boolean => t.nearest !== null && t.cheapest.every((c) => c.read !== null);
