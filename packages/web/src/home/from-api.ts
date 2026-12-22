/**
 * The home's tiles, facts and transit slot read from viafrei-api through the site cache (viafrei-web#13), in the
 * shape the home renders today's digest answers in (`lib/tiles.ts` `PageTiles`), so `layouts/Home.astro` changes only
 * where it reads them. Three reads, in parallel and under the panel deadline:
 *  - the released GET /v1/germany, from which the site derives the charging, lorry, car-park and lifts tiles and the
 *    charging and lorry facts, and GET /v1/motorways, whose per-motorway reports sum to the roads fact (`national.ts`);
 *  - GET /v1/germany/now for what /v1/germany does not answer: the reports, fuel, punctuality, jams
 *    and main-station tiles (the punctuality fact is the punctuality tile's lead Land).
 * The transit slot is the site's own and, by today's rule, shown only when live: its one state, "arriving", carries no
 * figure, so it is not shown. The fuel tile reads GET /v1/fuel/national (Release A, owner 2026-12-10; site key only,
 * never kept): per grade the median and the cheapest with its station, the MTS-K note in the tile; no answer is the
 * tile's honest "not readable right now", never a kept figure. A tile of an answer that did not arrive is the home's kept last good one (`withKept`) and,
 * without one, the slot's error tile (no figure, no credit); a fact of a missing answer is the kept one or left out, as
 * on the digest path. Every other outcome is rendered by the part itself (`tiles-render.ts`).
 *
 * The home's only source (the site reads no digest).
 */
import { nationalKeeperOf, type NationalKeeper } from "./national-keeper.js";
import { createApiCache, SITE_CACHE_RULES, siteApiLimiter, type ApiCache } from "../api/cache.js";
import { trimSiteAnswer } from "../api/trim.js";
import { EMBEDDED_TILES, FACTS, errorTile, withKept, type EmbeddedTileId, type FactId, type PageTiles, type TileResult } from "../lib/tiles.js";
import type { Lang } from "../site/pages.js";
import { isPlaceSlug } from "../site/places.js";
import { logLine } from "../lib/log.js";
import { readNow, type NowFacts, type NowRead, type NowTiles } from "./germany-now.js";
import { readMotorwayReports, readNational, type MotorwaysRead, type NationalRead } from "./national.js";
import { HOME_NEEDS, TRANSIT_ARRIVING, fuelNationalTile, fuelWithheldTile, rankedLands, renderFact, renderTile, type FuelNational, type FuelNationalGrade, type FuelNationalTown, type RenderContext, type Rendered } from "./tiles-render.js";

let shared: { readonly url: string; readonly cache: ApiCache } | null = null;

/** The one site cache per API origin, for the life of the process. */
export function siteApiCache(apiUrl: string): ApiCache {
  if (shared?.url !== apiUrl) shared = { url: apiUrl, cache: createApiCache({ baseUrl: apiUrl, name: "site", rules: SITE_CACHE_RULES, limiter: siteApiLimiter(), trim: trimSiteAnswer }) };
  return shared.cache;
}

/** Forget the site cache (tests: each starts from an empty process). */
export function clearSiteApiCache(): void {
  shared = null;
}

export type ApiTileOptions = {
  readonly cache: ApiCache;
  readonly timeoutMs: number;
  /**
   * The keeper of the national reads (`home/national-keeper.ts`): it pins the home's keys and refreshes them ahead of
   * expiry. Default: the site cache's own (`siteApiCache`); any other cache has none unless one is handed (null: none).
   */
  readonly keeper?: NationalKeeper | null;
  /**
   * false: no national fuel read (a page that shows no fuel tile, the business page); its slot is the error tile.
   * "withheld": no read either, and the slot is the withheld tile (an agent the fuel board is withheld from, condition 10).
   */
  readonly fuel?: boolean | "withheld";
};

const NATIONAL_TILES: ReadonlySet<EmbeddedTileId> = new Set<EmbeddedTileId>(["charging", "lorry", "carparks", "lifts"]);
const NO_ANSWER = "api: no answer";

/** A rendered tile or fact as the page's result; one naming a source with no credit line says no credits (`null`, #1190 B7). */
const result = (id: TileResult["id"], r: Rendered, cadenceSeconds: number | null): TileResult => ({
  id,
  fetched: "ok",
  html: r.html,
  cadenceSeconds,
  credits: r.uncredited === true ? null : r.credits,
  ...(r.sourceUrls === undefined ? {} : { creditSourceUrls: r.sourceUrls }),
});

/** What the home asks GET /v1/germany/now for: every live tile but fuel, which GET /v1/fuel/national answers. */
export const NOW_NEEDS = HOME_NEEDS.filter((id) => id !== "fuel");

/** The path of the national fuel figures (Release A, site key only). */
export const FUEL_NATIONAL_PATH = "/v1/fuel/national" as const;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/**
 * GET /v1/fuel/national, read per view (never kept: `NEVER_CACHED`; the API answers it `private, no-store`); null when
 * it did not answer or answered no list.
 *
 * It is the home's one read made on every view: its other national reads are held and kept fresh ahead of expiry
 * (`home/national-keeper.ts`), so they never wait for a permit. So it is the page's own read and asks in the limiter's
 * `first` lane. In the card lane it queued behind every other page's card reads, and with no copy to fall back on it
 * failed. Prod, 2026-12-18: the home's `page_degraded` lines showed `limiter_in_flight` 16 and `limiter_queued` 20 to 66,
 * the read refused within the panel deadline, and the tile said its figures could not be read. The API itself answered
 * in under 70 ms.
 */
export async function readFuelNational(cache: ApiCache, o: { readonly timeoutMs?: number } = {}): Promise<FuelNational | null> {
  const a = await cache.get<unknown>(FUEL_NATIONAL_PATH, undefined, { ...o, first: true });
  return a.state !== "fresh" && a.state !== "stale" ? null : fuelNationalOf(a.envelope);
}

/** A price as the API writes it ("1.739", euros per litre, to the tenth of a cent). */
const PRICE = /^\d{1,2}\.\d{1,3}$/u;
const instant = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));
/** A station's published word: a string, else null (web 0.12.13 prod: a word that was not a string was trimmed, a 500). */
const word = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** `FuelNationalCheapest.town` (the API's `FuelBoardTown`); null when it is null or off that shape (the city names it then). */
function fuelTownOf(v: unknown): FuelNationalTown | null {
  if (!isObj(v) || typeof v["ags"] !== "string" || typeof v["name"] !== "string") return null;
  const slug = v["slug"];
  return { ags: v["ags"], name: v["name"], slug: typeof slug === "string" && isPlaceSlug(slug) ? slug : null };
}

/**
 * One grade of GET /v1/fuel/national as viafrei-api's `FuelNationalGrade` states it, or null when it is off that shape.
 * The count is `stations` (a whole number above zero): web 0.16.0 read a `sample` the API never sent (the site's
 * proposal's name) and printed "NaN Tankstellen" on every grade (prod, 2026-12-19). A grade whose figures (the count,
 * the two prices, the three instants) are off the contract is left out, never printed with a missing figure; a station
 * word or a town off it is read as absent, the row kept.
 */
export function fuelNationalGradeOf(v: unknown): FuelNationalGrade | null {
  if (!isObj(v) || !isObj(v["cheapest"])) return null;
  const c = v["cheapest"];
  const { grade, stations, medianEur, cheapestEur, observedFrom, observedTo } = v;
  if (typeof grade !== "string" || typeof stations !== "number" || !Number.isInteger(stations) || stations < 1) return null;
  if (typeof medianEur !== "string" || !PRICE.test(medianEur) || typeof cheapestEur !== "string" || !PRICE.test(cheapestEur)) return null;
  if (!instant(observedFrom) || !instant(observedTo) || !instant(c["observedAt"])) return null;
  const cheapest = { brand: word(c["brand"]), name: word(c["name"]), street: word(c["street"]), houseNo: word(c["houseNo"]), postcode: word(c["postcode"]), city: word(c["city"]), town: fuelTownOf(c["town"]), observedAt: c["observedAt"] };
  return { grade, stations, medianEur, cheapestEur, observedFrom, observedTo, cheapest };
}

/**
 * GET /v1/fuel/national's envelope as the tile reads it; null when it holds no list of grades. Each grade is checked
 * against the contract (`fuelNationalGradeOf`); one off it is left out and the refusal logged, so a drift between the
 * API and the site shows in the log, never as "NaN" on the page.
 */
export function fuelNationalOf(env: { readonly data: unknown; readonly meta?: unknown }): FuelNational | null {
  const data = isObj(env.data) ? env.data : null;
  const meta = isObj(env.meta) ? env.meta : {};
  if (data === null || !Array.isArray(data["grades"])) return null;
  const read: unknown[] = data["grades"];
  const grades = read.map(fuelNationalGradeOf).filter((g): g is FuelNationalGrade => g !== null);
  if (grades.length < read.length) logLine(40, { kind: "api_answer_off_contract", key: FUEL_NATIONAL_PATH, count: read.length - grades.length }, "the API's national fuel answer holds a grade off its contract; the grade is not shown");
  const notes = isObj(meta["notes"]) ? meta["notes"] : {};
  const purpose = Array.isArray(notes["purpose"]) ? notes["purpose"].map(str).filter((x): x is string => x !== null).join(" ") || null : str(notes["purpose"]);
  const attribution = Array.isArray(meta["attribution"]) ? meta["attribution"].map((x) => (isObj(x) ? str(x["text"]) : str(x))).filter((x): x is string => x !== null) : [];
  // each line's own licence text and source, from the structured credit of the same text (`meta.credits`)
  const credits = (Array.isArray(meta["credits"]) ? meta["credits"] : []).filter(isObj);
  const lines = attribution.map((text) => {
    const c = credits.find((x) => str(x["text"]) === text);
    return { text, licenceUrl: c === undefined ? null : str(c["licenceUrl"]), sourceUrl: c === undefined ? null : str(c["sourceUrl"]) };
  });
  const w = data["windowSeconds"];
  return { grades, windowSeconds: typeof w === "number" && Number.isFinite(w) && w > 0 ? w : null, attribution: lines, attributionUrl: str(meta["attributionUrl"]), purpose, generatedAt: str(meta["generatedAt"]) ?? new Date().toISOString() };
}

/** The fuel slot from GET /v1/fuel/national's answer: its tile, or the honest error tile when it did not answer. */
export function fuelFromApi(lang: Lang, n: FuelNational | null): TileResult {
  const r = fuelNationalTile(lang, n);
  return n === null ? { id: "fuel", fetched: "error", html: r.html, cadenceSeconds: null, credits: [], reason: NO_ANSWER } : { id: "fuel", fetched: "ok", html: r.html, cadenceSeconds: null, credits: r.credits };
}

/** Every home tile, fact and the transit slot from the API's answers, a missing one answered from the kept copy. */
export async function fetchTilesFromApi(lang: Lang, o: ApiTileOptions): Promise<PageTiles> {
  const t = { timeoutMs: o.timeoutMs };
  // the national reads are pinned and kept fresh ahead of expiry from now on (`home/national-keeper.ts`): a later view finds them held
  const keeper = o.keeper !== undefined ? o.keeper : o.cache === shared?.cache ? nationalKeeperOf(o.cache) : null;
  keeper?.watch(lang, NOW_NEEDS, o.timeoutMs);
  const [national, now, motorways, fuel] = await Promise.all([
    readNational(o.cache, lang, t),
    readNow(o.cache, lang, NOW_NEEDS, t),
    readMotorwayReports(o.cache, lang, t),
    o.fuel === false || o.fuel === "withheld" ? Promise.resolve(null) : readFuelNational(o.cache, t),
  ]);
  const page = pageFromApi(lang, national, now, motorways, fuel, o.fuel === "withheld");
  // #992: every fact, in strip order; one the API did not answer (and no kept copy stands in for) is its error result,
  // which the business page shows as its error state and the home leaves out (`NationalBand.astro`)
  const facts = FACTS.map((id): TileResult => {
    const got = page.facts.find((f) => f.id === `fact-${id}`) ?? { id: `fact-${id}`, fetched: "error", html: "", cadenceSeconds: null, reason: NO_ANSWER };
    return withKept(got, `fact-${id}`, lang);
  });
  return {
    ...(Object.fromEntries(EMBEDDED_TILES.map((id) => [id, id === "fuel" ? page.fuel : withKept(page[id], `tile-${id}`, lang)])) as Record<EmbeddedTileId, TileResult>),
    facts,
    pending: page.pending,
  };
}

const ctxOf = (lang: Lang, meta: RenderContext["meta"], heldMs: number): RenderContext => ({ lang, meta, heldS: Math.floor(heldMs / 1000) });

/** The page's tiles from the two reads; null where a read gave nothing (its tiles are then error tiles, its facts left out). */
export function pageFromApi(lang: Lang, national: NationalRead | null, now: NowRead | null, motorways: MotorwaysRead | null, fuel: FuelNational | null = null, fuelWithheld = false): PageTiles {
  const nCtx = national === null ? null : ctxOf(lang, national.national.meta, national.heldMs);
  const wCtx = now === null ? null : ctxOf(lang, now.now.meta, now.heldMs);
  const nowTiles: NowTiles = { ...now?.now.data.tiles };
  const embedded = EMBEDDED_TILES.map((id): TileResult => {
    if (id === "fuel") return fuelWithheld ? { id, fetched: "ok", html: fuelWithheldTile(lang).html, cadenceSeconds: null, credits: [] } : fuelFromApi(lang, fuel);
    const fromNational = NATIONAL_TILES.has(id);
    const ctx = fromNational ? nCtx : wCtx;
    if (ctx === null) return { id, fetched: "error", html: errorTile(id, lang), cadenceSeconds: null, reason: NO_ANSWER };
    const parts: NowTiles = fromNational ? (national?.national.tiles ?? {}) : nowTiles;
    const r = renderTile(id, parts, ctx);
    // A places tile whose every source publishes states only is not shown (the digest answered it with nothing).
    return r === null ? { id, fetched: "ok", html: "", cadenceSeconds: parts[id]?.cadenceSeconds ?? null, credits: [] } : result(id, r, parts[id]?.cadenceSeconds ?? null);
  });
  const transit = renderTile("transit", { transit: TRANSIT_ARRIVING }, ctxOf(lang, (wCtx ?? nCtx)?.meta ?? EMPTY_META, 0));
  const mCtx = motorways === null ? null : ctxOf(lang, motorways.meta, motorways.heldMs);
  const factParts: NowFacts = { ...national?.national.facts, ...punctualityFact(nowTiles.punctuality), ...(motorways === null || national?.national.facts.roads !== undefined ? {} : { roads: motorways.roads }) };
  const facts = FACTS.flatMap((id: FactId): TileResult[] => {
    let ctx = nCtx;
    if (id === "punctuality") ctx = wCtx;
    else if (id === "roads" && national?.national.facts.roads === undefined) ctx = mCtx;
    const part = factParts[id];
    return ctx === null || part === undefined ? [] : [result(`fact-${id}`, renderFact(id, factParts, ctx), part.cadenceSeconds)];
  });
  return {
    ...(Object.fromEntries(embedded.map((r) => [r.id, r])) as Record<EmbeddedTileId, TileResult>),
    facts,
    // today's rule for the pending slot: shown only when live (ok or stale), else not at all (`lib/tiles.ts` `fetchPending`)
    pending: { transit: transit === null || (transit.state !== "ok" && transit.state !== "stale") ? null : result("transit", transit, TRANSIT_ARRIVING.cadenceSeconds) },
  };
}

/** The transit slot states no source and no time, so it needs no answer's frame: an empty one stands in. */
export const EMPTY_META: RenderContext["meta"] = { requestId: "", generatedAt: new Date(0).toISOString(), language: "", asOf: null, attribution: [], notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {} };

/** The punctuality fact: the punctuality tile's lead Land (`rankedLands`: most observed trips), under the tile's own sources. */
function punctualityFact(part: NowTiles["punctuality"]): NowFacts {
  if (part === undefined) return {};
  const base = { cadenceSeconds: part.cadenceSeconds, seen: part.seen, sources: part.sources, missingSources: part.missingSources };
  if (part.outcome !== "ok" || part.figures === undefined) return { punctuality: { ...base, outcome: part.outcome === "ok" ? "unavailable" : part.outcome } };
  const lead = rankedLands(part.figures.lands)[0];
  return { punctuality: lead === undefined ? { ...base, outcome: "empty" } : { ...base, outcome: "ok", figures: { figure: lead.sharePct, ags: lead.code, sourceFamily: null } } };
}
