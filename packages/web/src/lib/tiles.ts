/**
 * The live tiles' shared parts (#375 A3, #378): the ids the shell embeds, the tile's result shape, the shell's own
 * error tile and the home's kept answers (`withKept`, #772). The tiles are written from viafrei-api's answers
 * (`home/from-api.ts`). Isolation is the contract: a tile that fails, is slow, or answers something that is not a
 * tile renders as THAT tile's `is-error` state and the rest of the page is unaffected.
 */
import { agePill, esc, tileNote, tileShell, type MapPlatform } from "@viafrei/design";
import { t } from "../i18n/index.js";
import type { Lang } from "../site/pages.js";
import { declareHomeSlots, keepHome, keptHome, type HomeSlot } from "./home-kept.js";

/**
 * The ids the shell EMBEDS, in page order (#379 "Ihr Tag mit ViaFrei"): one
 * live tile per daily moment, then the moments' SECOND tiles. Fuel is back on
 * the home (#423, owner 2026-10-04) as the driving moment's second tile, in
 * the digest's narrow D5 shape — lowest and median observed, the sample and
 * its window, the MTS-K note in the credit element — and never in the hero
 * strip. A tile not on the page is not fetched, so its line cannot leak into
 * the sources list.
 * `jams` (#520, owner 2026-10-07: "traffic information inside the cities, the
 * most high priority feature now") is the jam moment's tile: the jams the
 * police report now in the ten largest cities, counted as `check_road_status`
 * counts them.
 * `station` (#519) is the station moment's SECOND tile: the last 30 minutes
 * at eight main stations, counted from the DELFI Trip Updates we already hold —
 * aggregates, never a train: the shell calls no provider, and the one stored
 * DB board (`db_station_boards`, #1269, the category 1-2 stations) is the
 * station page's, read through the digest, not a tile's.
 * `transit` (the scheduled bus and tram board) is defined in the digest's
 * registry and NOT live until #399, so it is not here: a tile with nothing to
 * show is not embedded rather than embedded empty.
 */
export const MOMENT_TILES = ["punctuality", "lifts", "reports", "jams", "lorry", "charging"] as const;
/** A moment's second tile, rendered under its first (`Moment.extra`). */
export const EXTRA_TILES = ["station", "fuel", "carparks"] as const;
export const EMBEDDED_TILES = [...MOMENT_TILES, ...EXTRA_TILES] as const;
export type EmbeddedTileId = (typeof EMBEDDED_TILES)[number];

/** The one-line FACTS of the "Heute" strip (`?view=fact` on the digest). */
export const FACTS = ["roads", "punctuality", "charging", "lorry"] as const;
export type FactId = (typeof FACTS)[number];

/**
 * Tiles the page has a SLOT for but no promise: `transit` is the scheduled
 * bus and tram board (#399). It is asked for on every render and shown only
 * when the digest answers it live (`is-ok` / `is-stale`); empty, error, slow
 * or absent means the slot is not rendered at all — never a placeholder that
 * reads like a feature.
 */
export const PENDING_TILES = ["transit"] as const;
export type PendingTileId = (typeof PENDING_TILES)[number];
type AnyId = EmbeddedTileId | `fact-${FactId}` | PendingTileId;

export type TileResult = {
  readonly id: AnyId;
  /**
   * `ok` means the digest answered a fragment (whatever state the fragment itself carries); `error` is the shell's own
   * placeholder; `deferred` (#564) means it missed the first render's panel deadline and is a loading placeholder the
   * page fills in the background (`lib/fill.ts`).
   */
  readonly fetched: "ok" | "error" | "deferred";
  readonly html: string;
  readonly cadenceSeconds: number | null;
  /**
   * The register ids this fragment credits, from its `Tile-Credits` header (#1190): empty when it credits nothing, null
   * when it does not say or says it unreadably. Absent on what the digest did not answer.
   */
  readonly credits?: readonly string[] | null;
  /**
   * For an API tile, each credited family's register page (its credit line's `sourceUrl`, null when none is stated):
   * viafrei-api credits by its own family ids, so the business page classes those by this page (#1190). Absent on a
   * digest fragment, whose credits are register ids.
   */
  readonly creditSourceUrls?: Readonly<Record<string, string | null>>;
  /** Why it is an error, for the log — never rendered. */
  readonly reason?: string;
  /** #772: the home's own last good answer stood in for one that did not arrive (`lib/home-kept.ts`). */
  readonly kept?: true;
};

export type FetchLike = (url: string, init: { readonly signal: AbortSignal; readonly headers: Record<string, string> }) => Promise<{
  readonly status: number;
  readonly headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export type TileFetchOptions = {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly fetchImpl?: FetchLike;
  /**
   * #944: the visitor's platform for the map links (`locals.mapPlatform`, the middleware's reduction of the
   * User-Agent to android | ios | other). Sent as `map=` to the fragments that carry map links, so it is part
   * of every key that keeps one (the fragment cache's `$args`, the kept motorway fragments by URL).
   */
  readonly mapPlatform?: MapPlatform | undefined;
};

/** #944: the `&map=` of a fragment URL — nothing for `other` (the digest's default), so those URLs and keys are unchanged. */
export function mapQuery(o: { readonly mapPlatform?: MapPlatform | undefined }): string {
  return o.mapPlatform === "android" || o.mapPlatform === "ios" ? `&map=${o.mapPlatform}` : "";
}

type TitleKey = `tiles.${EmbeddedTileId}`;
const TITLE_KEY: Readonly<Record<EmbeddedTileId, TitleKey>> = {
  punctuality: "tiles.punctuality",
  lifts: "tiles.lifts",
  reports: "tiles.reports",
  jams: "tiles.jams",
  lorry: "tiles.lorry",
  carparks: "tiles.carparks",
  charging: "tiles.charging",
  station: "tiles.station",
  fuel: "tiles.fuel",
};

/**
 * The shell's own error tile: the state's word on the pill, the error note,
 * NO figure and NO credit line — a figure without its source may not be shown
 * (#377 R3), and the shell has no source to show. The frame is the one every
 * tile has (`@viafrei/design` `tileShell`, #922), the digest's included.
 */
export function errorTile(id: EmbeddedTileId, lang: Lang): string {
  return tileShell({
    id,
    state: "error",
    title: esc(t(lang, TITLE_KEY[id])),
    pill: agePill({ word: esc(t(lang, "tile.error")) }),
    figure: { value: null, unit: esc("") },
    note: tileNote(esc(t(lang, "tile.errorNote"))),
    credits: [],
  });
}

export type PageTiles = Readonly<Record<EmbeddedTileId, TileResult>> & {
  /**
   * The facts, in strip order: every fact, one that did not answer as its error result (#992). The home shows only
   * those that answered.
   */
  readonly facts: readonly TileResult[];
  readonly pending: Readonly<Record<PendingTileId, TileResult | null>>;
};

/** Every home slot this module owns (#772): the kept store holds these and nothing else. */
export const HOME_TILE_SLOTS: readonly HomeSlot[] = [...EMBEDDED_TILES.map((id) => `tile-${id}` as const), ...FACTS.map((id) => `fact-${id}` as const), ...PENDING_TILES.map((id) => `pending-${id}` as const)];
declareHomeSlots(HOME_TILE_SLOTS);

/** The reason a fact that answered without a figure is recorded under: an answer, never kept over. */
const NOT_LIVE = "fact not live";

/** The reason of the licence gate's 404: an answer that stands. */
const GATED = "HTTP 404";

/** `is-ok` or `is-stale`: a tile carrying a figure. */
export function isLive(html: string): boolean {
  return /^<section class="tile (?:tile--fact )?is-(ok|stale)(?: vf-noclarity)?"/.test(html);
}

/**
 * #772: a live answer is kept for its own cadence; one that did not ARRIVE (a timeout, a refused connection, a 5xx,
 * a body that is not ours) is answered from the kept one while it is young enough. A 404 (the licence gate) and an
 * answer that is not live are answers and stand.
 */
export function withKept(r: TileResult, slot: HomeSlot, lang: Lang): TileResult {
  if (r.fetched === "ok") {
    if (r.cadenceSeconds !== null && isLive(r.html)) keepHome(slot, lang, r.html, r.cadenceSeconds, r.cadenceSeconds);
    return r;
  }
  if (r.reason === NOT_LIVE || r.reason === GATED) return r;
  const k = keptHome(slot, lang);
  return k === null ? r : { id: r.id, fetched: "ok", html: k.html, cadenceSeconds: k.cadenceSeconds, kept: true };
}
