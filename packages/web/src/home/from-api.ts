/**
 * The home's tiles, facts and transit slot read from viafrei-api through the site cache (viafrei-web#13), in the
 * shape the home renders today's digest answers in (`lib/tiles.ts` `PageTiles`), so `layouts/Home.astro` changes only
 * where it reads them. Three reads, in parallel and under the panel deadline:
 *  - the released GET /v1/germany, from which the site derives the charging, lorry, car-park and lifts tiles and the
 *    charging and lorry facts, and GET /v1/motorways, whose per-motorway reports sum to the roads fact (`national.ts`);
 *  - GET /v1/germany/now for what /v1/germany does not answer: the reports, fuel, punctuality, jams
 *    and main-station tiles (the punctuality fact is the punctuality tile's lead Land).
 * The transit slot is the site's own and, by today's rule (`lib/tiles.ts` `fetchPending`), shown only when live: its
 * one state, "arriving", carries no figure, so it is not shown, as today's page does not show it. The fuel tile stays
 * the digest's (owner, 2026-12-05): it is read from the digest as today's page reads it (`lib/tiles.ts` `fetchHomeTile`,
 * under the panel deadline, its credits on the tile and so in the page's sources), and nothing fuel is read from the
 * API; past the deadline it is today's frame the page fills in the background. A tile of an answer that did not arrive is the home's kept last good one (`withKept`) and,
 * without one, the slot's error tile (no figure, no credit); a fact of a missing answer is the kept one or left out, as
 * on the digest path. Every other outcome is rendered by the part itself (`tiles-render.ts`).
 *
 * Off by default: `WEB_API_SOURCES` holding `home` (or `WEB_HOME_SOURCE=api`), with `VIAFREI_API_URL`, switches it
 * on (`lib/env.ts` `fromApi`). Every read here is a released operation of the contract (GET /v1/germany/now since the
 * contract at f77fea88); none is pending.
 */
import { nationalKeeperOf, type NationalKeeper } from "./national-keeper.js";
import { createApiCache, SITE_CACHE_RULES, siteApiLimiter, type ApiCache } from "../api/cache.js";
import { trimSiteAnswer } from "../api/trim.js";
import { t } from "../i18n/index.js";
import { tilePlaceholder } from "../lib/fill.js";
import { EMBEDDED_TILES, FACTS, errorTile, fetchHomeTile, tileFillPath, withKept, type EmbeddedTileId, type FactId, type PageTiles, type TileFetchOptions, type TileResult } from "../lib/tiles.js";
import type { Lang } from "../site/pages.js";
import { readNow, type NowFacts, type NowRead, type NowTiles } from "./germany-now.js";
import { readMotorwayReports, readNational, type MotorwaysRead, type NationalRead } from "./national.js";
import { HOME_NEEDS, TRANSIT_ARRIVING, renderFact, renderTile, type RenderContext, type Rendered } from "./tiles-render.js";

let shared: { readonly url: string; readonly cache: ApiCache } | null = null;

/** The one site cache per API origin, for the life of the process. */
export function siteApiCache(apiUrl: string): ApiCache {
  if (shared?.url !== apiUrl) shared = { url: apiUrl, cache: createApiCache({ baseUrl: apiUrl, name: "site", rules: SITE_CACHE_RULES, limiter: siteApiLimiter(), trim: trimSiteAnswer }) };
  return shared.cache;
}

export type ApiTileOptions = {
  readonly cache: ApiCache;
  readonly timeoutMs: number;
  /**
   * The keeper of the national reads (`home/national-keeper.ts`): it pins the home's keys and refreshes them ahead of
   * expiry. Default: the site cache's own (`siteApiCache`); any other cache has none unless one is handed (null: none).
   */
  readonly keeper?: NationalKeeper | null;
  /** The digest the fuel tile is still read from (owner, 2026-12-05), its `timeoutMs` the panel deadline. */
  readonly digest: TileFetchOptions;
};

const NATIONAL_TILES: ReadonlySet<EmbeddedTileId> = new Set<EmbeddedTileId>(["charging", "lorry", "carparks", "lifts"]);
const NO_ANSWER = "api: no answer";

const result = (id: TileResult["id"], r: Rendered, cadenceSeconds: number | null): TileResult => ({ id, fetched: "ok", html: r.html, cadenceSeconds, credits: r.credits });

/** What the home asks GET /v1/germany/now for: every live tile but fuel, which stays the digest's (`fuelFrame`). */
export const NOW_NEEDS = HOME_NEEDS.filter((id) => id !== "fuel");

/** Why `pageFromApi`'s fuel slot is a frame: no API answer fills it; `fetchTilesFromApi` asks the digest. */
export const FUEL_ON_DIGEST = "fuel stays on the digest";

/**
 * The fuel slot of the API's answers alone (`pageFromApi`; owner, 2026-12-05: fuel stays on the digest): today's frame
 * for a fuel tile still to come, the loading tile whose `data-vf-fill` the fill script asks `/fragment/tile?id=fuel`
 * for. The page carries the digest's own tile, read by `fetchTilesFromApi`; this stands only where nothing was read.
 */
export function fuelFrame(lang: Lang): TileResult {
  return { id: "fuel", fetched: "deferred", html: tilePlaceholder("fuel", t(lang, "tiles.fuel"), lang, tileFillPath("fuel", lang)), cadenceSeconds: null, reason: FUEL_ON_DIGEST };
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
    // the fuel tile is today's: the digest's, under the same deadline
    fetchHomeTile("fuel", lang, o.digest),
  ]);
  const page = pageFromApi(lang, national, now, motorways);
  const facts = FACTS.flatMap((id): TileResult[] => {
    const got = page.facts.find((f) => f.id === `fact-${id}`) ?? { id: `fact-${id}`, fetched: "error", html: "", cadenceSeconds: null, reason: NO_ANSWER };
    const r = withKept(got, `fact-${id}`, lang);
    return r.fetched === "ok" ? [r] : [];
  });
  return {
    ...(Object.fromEntries(EMBEDDED_TILES.map((id) => [id, id === "fuel" ? fuel : withKept(page[id], `tile-${id}`, lang)])) as Record<EmbeddedTileId, TileResult>),
    facts,
    pending: page.pending,
  };
}

const ctxOf = (lang: Lang, meta: RenderContext["meta"], heldMs: number): RenderContext => ({ lang, meta, heldS: Math.floor(heldMs / 1000) });

/** The page's tiles from the two reads; null where a read gave nothing (its tiles are then error tiles, its facts left out). */
export function pageFromApi(lang: Lang, national: NationalRead | null, now: NowRead | null, motorways: MotorwaysRead | null): PageTiles {
  const nCtx = national === null ? null : ctxOf(lang, national.national.meta, national.heldMs);
  const wCtx = now === null ? null : ctxOf(lang, now.now.meta, now.heldMs);
  const nowTiles: NowTiles = { ...now?.now.data.tiles };
  const embedded = EMBEDDED_TILES.map((id): TileResult => {
    if (id === "fuel") return fuelFrame(lang);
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

/** The punctuality fact: the punctuality tile's lead Land (the largest late share), under the tile's own sources. */
function punctualityFact(part: NowTiles["punctuality"]): NowFacts {
  if (part === undefined) return {};
  const base = { cadenceSeconds: part.cadenceSeconds, seen: part.seen, sources: part.sources, missingSources: part.missingSources };
  if (part.outcome !== "ok" || part.figures === undefined) return { punctuality: { ...base, outcome: part.outcome === "ok" ? "unavailable" : part.outcome } };
  const lead = part.figures.lands.filter((l) => l.withheld === null && l.observed > 0).sort((x, y) => y.sharePct - x.sharePct || y.observed - x.observed)[0];
  return { punctuality: lead === undefined ? { ...base, outcome: "empty" } : { ...base, outcome: "ok", figures: { figure: lead.sharePct, ags: lead.code, sourceFamily: null } } };
}
