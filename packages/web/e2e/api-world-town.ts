/**
 * A whole town's charging sites and filling stations in the browser suites' world (`api-world.ts`), as viafrei-api answers
 * `ags` since 2.39.0: Köln with the planted sites of the city, Berlin with more sites than one list holds, every other town
 * with two; synthetic prices, compared by the API's own rule. The one filling station's rows are the mock's recorded ones.
 */
import { NOW } from "./fixture-world.js";
import { snapshotOf } from "../test/api-mock.js";
import { chargingSite, plantedSites, type PlantedPoint, type PlantedSite } from "./api-world-energy.js";

type Row = Record<string, unknown>;
type Answer = { readonly rows: readonly Row[]; readonly limit: number; readonly total: number; readonly area: Row };
const KOELN = "05315000";
const BERLIN = "11000000";
/** How many sites and stations the place catalogue says a town has. */
export const TOWN_COUNTS = (ags: string): { readonly chargingSites: number; readonly fuelStations: number } => ({ chargingSites: sitesOf(ags).length, fuelStations: ags === "09564000" ? 0 : 12 });

const days = (n: number): string => new Date(NOW.getTime() - n * 86_400_000).toISOString();
type Price = { readonly amount: number; readonly tax: "included" | "excluded" | "not_stated"; readonly session?: number; readonly daysOld?: number };
/** A site's price by its place in the list: compared ones, a net one, one with a start fee, one of no stated tax, an old one, none. */
const PRICES: readonly (Price | null)[] = [
  { amount: 0.49, tax: "included" },
  { amount: 0.39, tax: "excluded" },
  { amount: 0.45, tax: "included", session: 1.5 },
  { amount: 0.35, tax: "not_stated" },
  { amount: 0.33, tax: "included", daysOld: 200 },
  null,
];
const KW: readonly number[] = [22, 300, 50, 11, 150, 22];

/** Made-up sites of a town, two kilometres apart. */
const madeUp = (n: number, town: string): readonly PlantedSite[] =>
  Array.from({ length: n }, (_, i): PlantedSite => {
    const point: PlantedPoint = { kw: KW[i % KW.length]!, ...(i % 2 === 0 ? { state: "available", ageMin: 3 } : {}), plug: KW[i % KW.length]! > 22 ? "ccs2" : "type2" };
    return { family: "afir_enbw_stat", id: `${town}-${String(i)}`, name: `Beispiel-Ladepark ${String(i + 1)}`, operator: "Beispiel Strom", operatorKey: null, street: "Beispielstraße", number: String(i + 1), city: town, lat: 51, lon: 10, distanceM: 300 + i * 200, points: [point, point] };
  });
function sitesOf(ags: string): readonly PlantedSite[] {
  if (ags === KOELN) return plantedSites().filter((x) => x.city === "Köln");
  return ags === BERLIN ? madeUp(22, "Beispielstadt") : madeUp(2, "Beispielort");
}

function classOf(kw: unknown, current: unknown): string | null {
  if (typeof kw !== "number") return null;
  if (current === "ac") return "ac";
  return kw < 150 ? "dc_below_150" : "from_150";
}
/** Why the API compares a price not; null: it does. */
function reasonOf(p: Price | null, powerClass: string | null): string | null {
  if (p === null) return "no_price_per_kwh";
  if (p.tax === "not_stated") return "tax_not_stated";
  if ((p.daysOld ?? 0) > 90) return "price_old";
  return powerClass === null ? "class_not_stated" : null;
}
/** A price as compared: the fee of a start spread over 30 kWh, the VAT in it. */
const comparedOf = (p: Price): number => round((p.amount + (p.session ?? 0) / 30) * (p.tax === "excluded" ? 1.19 : 1));
const round = (n: number): number => Math.round(n * 1e6) / 1e6;

/** A site with the prices of its points and how the API compares each. */
function priced(site: Row, p: Price | null): Row {
  const chargePoints = (site["chargePoints"] as readonly Row[]).map((pt) => {
    const powerClass = classOf(pt["maxPowerKw"], pt["current"]);
    const amount = (x: number, tax = p?.tax ?? "included"): Row => ({ amount: x, currency: "EUR", tax, taxRate: null });
    const prices = p === null ? null : { perKwh: amount(p.amount), perMinute: null, perSession: p.session === undefined ? null : amount(p.session), timeFees: [], updatedAt: days(p.daysOld ?? 1) };
    const reason = reasonOf(p, powerClass);
    const perKwh = p === null || reason !== null ? null : comparedOf(p);
    return { ...pt, prices, ranking: { powerClass, ranked: reason === null, reason, perKwh, vatAddedByUs: reason === null && p?.tax === "excluded" } };
  });
  return { ...site, chargePoints };
}
const rankingOf = (p: Row): { readonly powerClass: string | null; readonly ranked: boolean; readonly perKwh: number | null; readonly vatAddedByUs: boolean } => p["ranking"] as never;
const pointsOf = (s: Row): readonly Row[] => s["chargePoints"] as readonly Row[];
const without = (o: Row, key: string): Row => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));

/** GET /v1/charging-options with `ags`: the town's list in the order asked, and the figures of the whole town. */
export function townCharging(q: URLSearchParams): Answer | undefined {
  const ags = q.get("ags");
  if (ags === null) return undefined;
  const limit = Number(q.get("limit") ?? "20");
  const all = sitesOf(ags).map((x, i) => priced(chargingSite(x, q.get("lang") ?? "de", () => true), PRICES[i % PRICES.length]!));
  const points = all.flatMap(pointsOf);
  const prices = ["ac", "dc_below_150", "from_150"].map((powerClass) => {
    const own = all.flatMap((s) => pointsOf(s).filter((p) => rankingOf(p).powerClass === powerClass).map((p) => ({ s, p })));
    const ranked = own.filter(({ p }) => rankingOf(p).ranked).sort((a, b) => rankingOf(a.p).perKwh! - rankingOf(b.p).perKwh!);
    const best = ranked[0];
    const lowest = best === undefined ? null : { perKwh: rankingOf(best.p).perKwh, vatAddedByUs: rankingOf(best.p).vatAddedByUs, updatedAt: (best.p["prices"] as Row)["updatedAt"], sourceFamily: best.s["sourceFamily"] };
    return { powerClass, points: own.length, priced: own.filter(({ p }) => p["prices"] !== null).length, ranked: ranked.length, lowest };
  });
  const kws = points.flatMap((p) => (typeof p["maxPowerKw"] === "number" ? [p["maxPowerKw"]] : []));
  const area = {
    town: { ags, name: "Beispielstadt", location: { lat: 51, lon: 10 } }, matched: all.length, sites: all.length, points: points.length, maxPowerKw: kws.length === 0 ? null : Math.max(...kws),
    openAroundTheClock: 1, sourceFamilies: [...new Set(all.map((s) => s["sourceFamily"]))].sort(), leavesOut: ags === BERLIN ? ["no_town_confirmed"] : [], prices, comparison: { kwh: 30, vatPercent: 19, maxAgeDays: 90, adHoc: true },
  };
  const page = (rows: readonly Row[]): Answer => ({ rows: rows.slice(0, limit), limit, total: rows.length, area });
  const bare = (s: Row): Row => ({ ...s, chargePoints: pointsOf(s).map((p) => without(p, "ranking")) });
  const max = (s: Row): number => Math.max(0, ...pointsOf(s).map((p) => Number(p["maxPowerKw"] ?? 0)));
  if (q.get("sort") !== "price") return page(all.map(bare).sort((a, b) => (q.get("sort") === "power" ? max(b) - max(a) : 0) || Number(a["distanceM"]) - Number(b["distanceM"])));
  const rows = all.flatMap((s) => {
    const own = pointsOf(s).filter((p) => rankingOf(p).powerClass === q.get("power_class"));
    if (own.length === 0) return [];
    const best = own.filter((p) => rankingOf(p).ranked)[0];
    const published = best === undefined ? null : (best["prices"] as { readonly perKwh: Row; readonly updatedAt: string });
    const bestPrice = best === undefined || published === null ? null : { chargePointId: best["id"], powerClass: q.get("power_class"), perKwh: rankingOf(best).perKwh, published: published.perKwh, vatAddedByUs: rankingOf(best).vatAddedByUs, updatedAt: published.updatedAt };
    return [{ ...s, chargePoints: own, bestPrice }];
  });
  const cost = (s: Row): number => Number((s["bestPrice"] as Row | null)?.["perKwh"] ?? Number.POSITIVE_INFINITY);
  return page(rows.sort((a, b) => (cost(a) === cost(b) ? 0 : cost(a) - cost(b))));
}

/** GET /v1/fuel-options with `ags`: the mock's recorded stations, as many as asked, and how many the town has. */
export function townFuel(q: URLSearchParams): { readonly data: readonly unknown[]; readonly meta: Row } {
  const ags = q.get("ags") ?? "";
  const rows = snapshotOf<{ readonly data: readonly unknown[] }>("listFuelOptions")?.data ?? [];
  return { data: rows.slice(0, Number(q.get("limit") ?? "10")), meta: { town: { ags, name: "Beispielstadt", location: { lat: 51, lon: 10 }, stations: TOWN_COUNTS(ags).fuelStations, sourceFamilies: ["tankerkoenig"], leavesOut: [] } } };
}
