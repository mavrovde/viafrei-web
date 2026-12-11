/**
 * The home's tiles the released viafrei-api already answers (viafrei-web#13): GET /v1/germany carries, per source
 * family, the charging sites and points, the parking sites by kind, the station lifts and escalators by state and the
 * road situations by kind; with each family's freshness in `meta.freshness`. The site derives from it the parts the
 * main app's digest rendered as the charging, lorry, car-park and lifts tiles and the roads, charging and lorry facts,
 * in the shape `tiles-render.ts` renders (`NowTiles` parts), so no new operation is needed for them.
 *
 * What the derivation keeps from the digest, rule by rule:
 *  - a places tile counts per source and leads with one source, never a sum (`tiles-render.ts`); a source's figure is
 *    its spaces (`SummaryCount.spaces` of a parking row; a source that states no capacity answers null, so its figure
 *    is its sites, under the sites' own unit, as the digest wrote a source without a capacity);
 *  - the lifts tile is one source, the largest (the digest read Deutsche Bahn's equipment list alone, the largest),
 *    its figure every lift and escalator of it not working (inactive or unknown), as `analysis/facilities.ts` counted;
 *  - a charging register (`ChargingFamilySummary.register`) is no part of the charging count: the digest left the monthly
 *    Ladesaeulenregister out of the tile and fact (the main app's `queries/places.sql.ts`);
 *  - the roads fact is the reports on the motorways, credited per source: `onMotorways` of
 *    /v1/germany's situations; while the API names none, the sum of GET /v1/motorways' per-motorway situations
 *    (credited to the source those rows name; /v1/germany's own counts are every road's, not the motorways');
 *  - every part's age is its sources' freshness, the newest for a sum, the lead's for a lead.
 */
import type { ApiCache, CachedReadOptions } from "../api/cache.js";
import type { Lang } from "../site/pages.js";
import { metaOf, type NowFact, type NowFacts, type NowLifts, type NowMeta, type NowSeen, type NowSourceCount, type NowTiles, type Part } from "./germany-now.js";
import { SETTINGS } from "../lib/settings.js";
import { apiLangOf } from "../api/client.js";

export const NATIONAL_PATH = "/v1/germany";
/** How often the digest rendered these tiles (its tile cadence); the API's answer does not name one. */
const CADENCE_S = SETTINGS.nationalCadenceS;
/** A family the answer names no freshness for is a figure of unknown age: shown as never seen, and stale. */
const UNSEEN: NowSeen = { at: null, ageS: null, staleAfterS: 0, stale: true };

type Freshness = { readonly family: string; readonly dataAsOf: string | null; readonly ageS: number | null; readonly staleAfterS: number; readonly stale: boolean };
type Count = { readonly key: string; readonly count: number; readonly sourceFamily: string; readonly spaces?: number | null; readonly onMotorways?: number | null };
type Charging = { readonly sites: number; readonly chargePoints: number; readonly sourceFamily: string; readonly register?: boolean };
type Facility = { readonly kind: string; readonly state: string; readonly count: number; readonly stations: number; readonly sourceFamily: string };

export type National = {
  readonly tiles: Pick<NowTiles, "charging" | "lorry" | "carparks" | "lifts">;
  readonly facts: Pick<NowFacts, "charging" | "lorry" | "roads">;
  readonly meta: NowMeta;
};
export type NationalRead = { readonly national: National; readonly heldMs: number };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === "string";
const rows = <T>(v: unknown, ok: (x: Record<string, unknown>) => boolean): readonly T[] => (Array.isArray(v) ? (v.filter((x) => isObj(x) && ok(x)) as T[]) : []);

function freshnessOf(meta: Record<string, unknown>): ReadonlyMap<string, NowSeen> {
  const list = rows<Freshness>(meta["freshness"], (x) => str(x["family"]) && num(x["staleAfterS"]) && typeof x["stale"] === "boolean");
  return new Map(list.map((f) => [f.family, { at: f.dataAsOf, ageS: f.ageS, staleAfterS: f.staleAfterS, stale: f.stale }]));
}

const newestOf = (list: readonly NowSeen[]): NowSeen => list.reduce<NowSeen | null>((best, x) => (best === null || (x.at !== null && (best.at === null || x.at > best.at)) ? x : best), null) ?? UNSEEN;
const part = <F>(sources: readonly string[], seen: NowSeen, figures: F | null): Part<F> =>
  figures === null ? { outcome: "empty", cadenceSeconds: CADENCE_S, seen, sources: [...new Set(sources)], missingSources: [] } : { outcome: "ok", cadenceSeconds: CADENCE_S, seen, sources: [...new Set(sources)], missingSources: [], figures };

/** The parts from GET /v1/germany's answer; null when its frame does not hold. */
export function asNational(envelope: unknown): National | null {
  if (!isObj(envelope) || !isObj(envelope["data"]) || !isObj(envelope["meta"])) return null;
  const meta = metaOf(envelope["meta"]);
  if (meta === null) return null;
  const d = envelope["data"];
  const seenOf = ((m) => (family: string): NowSeen => m.get(family) ?? UNSEEN)(freshnessOf(envelope["meta"]));

  const counts = (list: readonly { readonly sourceFamily: string; readonly sites: number; readonly units: number | null }[]): readonly NowSourceCount[] =>
    list.map((e) => ({ ...e, seen: seenOf(e.sourceFamily), statusOnly: false }));
  const places = (list: readonly NowSourceCount[]): Part<{ readonly counts: readonly NowSourceCount[] }> =>
    part(
      list.map((e) => e.sourceFamily),
      newestOf(list.map((e) => e.seen)),
      list.length === 0 ? null : { counts: list },
    );
  const lead = (list: readonly NowSourceCount[]): NowSourceCount | undefined => [...list].sort((a, b) => (b.units ?? b.sites) - (a.units ?? a.sites) || a.sourceFamily.localeCompare(b.sourceFamily, "en"))[0];

  const charging = counts(rows<Charging>(d["charging"], (x) => num(x["sites"]) && num(x["chargePoints"]) && str(x["sourceFamily"]) && x["register"] !== true).map((c) => ({ sourceFamily: c.sourceFamily, sites: c.sites, units: c.chargePoints })));
  const parking = rows<Count>(d["parking"], (x) => str(x["key"]) && num(x["count"]) && str(x["sourceFamily"]));
  /** One row per source over the given kinds: its sites, and its spaces when every row of it states them. */
  const parkingOf = (kinds: (k: string) => boolean): readonly NowSourceCount[] => {
    const by = new Map<string, { sites: number; units: number | null }>();
    for (const r of parking.filter((x) => kinds(x.key))) {
      const was = by.get(r.sourceFamily) ?? { sites: 0, units: 0 };
      by.set(r.sourceFamily, { sites: was.sites + r.count, units: was.units === null || !num(r.spaces) ? null : was.units + r.spaces });
    }
    return counts([...by].map(([sourceFamily, v]) => ({ sourceFamily, ...v })));
  };
  const lorry = parkingOf((k) => k === "truck_parking");
  const carparks = parkingOf((k) => k !== "truck_parking");

  const allFacilities = rows<Facility>(d["facilities"], (x) => str(x["kind"]) && str(x["state"]) && num(x["count"]) && num(x["stations"]) && str(x["sourceFamily"]));
  const bySource = new Map<string, number>();
  for (const f of allFacilities) bySource.set(f.sourceFamily, (bySource.get(f.sourceFamily) ?? 0) + f.count);
  const liftSource = [...bySource].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"))[0]?.[0];
  const facilities = allFacilities.filter((f) => f.sourceFamily === liftSource);
  const notWorking = facilities.filter((f) => f.state !== "active");
  const total = facilities.reduce((n, f) => n + f.count, 0);
  const lifts: NowLifts = {
    total,
    outOfService: notWorking.reduce((n, f) => n + f.count, 0),
    unknown: facilities.filter((f) => f.state === "unknown").reduce((n, f) => n + f.count, 0),
    // Groups overlap (one station, a lift and an escalator): the largest is the only figure true of their union.
    stationsAffected: Math.max(0, ...notWorking.map((f) => f.stations)),
    groups: facilities.map((f) => ({ kind: f.kind, state: f.state, n: f.count, stations: f.stations, oldestSince: null })),
  };
  const liftFamilies = facilities.map((f) => f.sourceFamily);

  const fact = (e: NowSourceCount | undefined, figure: number | null): Part<NowFact> =>
    e === undefined || figure === null ? part<NowFact>([], UNSEEN, null) : part<NowFact>([e.sourceFamily], e.seen, { figure, ags: null, sourceFamily: e.sourceFamily });
  const lorryLead = lead(lorry.filter((e) => e.units !== null));
  const onMotorways = rows<Count>(d["situations"], (x) => str(x["sourceFamily"]) && num(x["onMotorways"]));
  const motorwayFamilies = [...new Set(onMotorways.filter((s) => (s.onMotorways ?? 0) > 0).map((s) => s.sourceFamily))];
  const motorwayTotal = onMotorways.reduce((n, s) => n + (s.onMotorways ?? 0), 0);

  return {
    tiles: {
      charging: places(charging),
      lorry: places(lorry),
      carparks: places(carparks),
      lifts: part(liftFamilies, newestOf([...new Set(liftFamilies)].map(seenOf)), total === 0 ? null : lifts),
    },
    facts: {
      charging: fact(lead(charging), lead(charging)?.units ?? null),
      // The lorry fact is a source's lorry SPACES; with no source stating them there is no such fact (as the digest's).
      ...(lorryLead === undefined ? {} : { lorry: fact(lorryLead, lorryLead.units) }),
      // Only once the API names the motorway share; until then the roads fact is GET /v1/motorways' (`asMotorwayReports`).
      ...(onMotorways.length === 0 ? {} : { roads: part<NowFact>(motorwayFamilies, newestOf(motorwayFamilies.map(seenOf)), motorwayTotal === 0 ? null : { figure: motorwayTotal, ags: null, sourceFamily: null }) }),
    },
    meta,
  };
}

/** GET /v1/germany through the site cache, in German on a German page and in English on every other. */
export async function readNational(cache: ApiCache, lang: Lang, o: Pick<CachedReadOptions, "timeoutMs"> = {}): Promise<NationalRead | null> {
  const answer = await cache.get<unknown>(NATIONAL_PATH, undefined, { apiLang: apiLangOf(lang), ...o });
  if (answer.state !== "fresh" && answer.state !== "stale") return null;
  const national = asNational(answer.envelope);
  return national === null ? null : { national, heldMs: answer.ageMs };
}

export const MOTORWAYS_PATH = "/v1/motorways";
export type MotorwaysRead = { readonly roads: Part<NowFact>; readonly meta: NowMeta; readonly heldMs: number };

/** The roads fact from GET /v1/motorways' answer: every motorway's situations in force, summed; null when the frame does not hold. */
export function asMotorwayReports(envelope: unknown): { readonly roads: Part<NowFact>; readonly meta: NowMeta } | null {
  if (!isObj(envelope) || !isObj(envelope["meta"])) return null;
  const meta = metaOf(envelope["meta"]);
  if (meta === null) return null;
  const list = rows<{ readonly situations: number; readonly sourceFamily: string }>(envelope["data"], (x) => num(x["situations"]) && str(x["sourceFamily"]));
  const seenOf = ((m) => (family: string): NowSeen => m.get(family) ?? UNSEEN)(freshnessOf(envelope["meta"]));
  const families = [...new Set(list.map((m) => m.sourceFamily))];
  const total = list.reduce((n, m) => n + m.situations, 0);
  return { roads: part<NowFact>(families, newestOf(families.map(seenOf)), total === 0 ? null : { figure: total, ags: null, sourceFamily: null }), meta };
}

/** GET /v1/motorways through the site cache. */
export async function readMotorwayReports(cache: ApiCache, lang: Lang, o: Pick<CachedReadOptions, "timeoutMs"> = {}): Promise<MotorwaysRead | null> {
  const answer = await cache.get<unknown>(MOTORWAYS_PATH, undefined, { apiLang: apiLangOf(lang), ...o });
  if (answer.state !== "fresh" && answer.state !== "stale") return null;
  const r = asMotorwayReports(answer.envelope);
  return r === null ? null : { ...r, heldMs: answer.ageMs };
}
