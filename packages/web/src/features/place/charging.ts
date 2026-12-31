/** The card of the charging sites, with its filter where the page has one. */
import { esc } from "@viafrei/design";
import { chargingFilterBarHtml, chargingFilterSummaryHtml, chargingNoMatchHtml, chargingSummaryHtml, type ChargingView, chargingViewOf, isChargingFiltered } from "../../blocks/charging-filter-bar.js";
import { chargingBlockHtml, chargingMapPart } from "../charging/block.js";
import { ENDED_SOURCE_YIELD_M } from "../charging/rules.js";
import { type Site, siteOf, tallyOf } from "../charging/site.js";
import { type BlockRead, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { num, objs, str } from "../../shared/json.js";
import { energyPath } from "../../site/energy.js";
import type { Lang } from "../../site/pages.js";
import { cardList, type CardView, cardWords, failedView, lead, note, placeCard, watchWords } from "./card.js";
import type { PlaceChargingFilter } from "./charging-read.js";
import { ageOf, energyPageLink, footOf, ring, type Row } from "./parts.js";
import { anchored, rowMarks, withinRing } from "./rows.js";
import { CHARGING_CARD_RADIUS_M, PLACE_RINGS_M, PLACE_SHOWN } from "./rules.js";

/** The charging site whose page the cards stand on: its page slug. */
export type OwnSite = { readonly slug: string };
/** A row is the page's own site when it carries the page's slug. */
export const isOwnSite = (s: { readonly slug: string | null }, own: OwnSite | null): boolean => own !== null && s.slug === own.slug;

/** The rows without the page's own charging site; all of them when there is none. */
const withoutOwnSite = (rows: readonly Row[], own: OwnSite | null): readonly Row[] =>
  rows.filter((x) => {
    const s = siteOf(x);
    return s === null || !isOwnSite(s, own);
  });

type SiteRow = { readonly site: Site; readonly metres: number | null; readonly x: Row };
/**
 * The sites in the order they are listed: nearest first, one of an ended source `ENDED_SOURCE_YIELD_M` behind its
 * distance, one whose every point is out of order last.
 */
export function chargingOrder(rows: readonly Row[]): readonly SiteRow[] {
  const sites = rows.flatMap((x) => {
    const site = siteOf(x);
    return site === null ? [] : [{ site, metres: num(x["distanceM"]), x }];
  });
  const rank = (x: SiteRow): number => (x.metres ?? 0) + (x.site.ended === null ? 0 : ENDED_SOURCE_YIELD_M);
  const dead = ({ site }: SiteRow): number => (site.ended === null && site.points.length > 0 && site.points.every((p) => p.state === "out_of_order") ? 1 : 0);
  return [...sites].sort((a, b) => dead(a) - dead(b) || rank(a) - rank(b));
}
/** Whether a site shows "no status data", which the list then explains. */
const showsUnknown = ({ site }: SiteRow): boolean => site.ended === null && site.points.some((p) => p.published) && tallyOf(site.points).unknown > 0;

/** The charging sites' blocks in their order, and whether one shows "no status data" (the station page's charging half writes the same). */
export function chargingItems(lang: Lang, rows: readonly Row[], now: Date): { readonly items: readonly string[]; readonly unknown: boolean } {
  const sites = chargingOrder(rows);
  const items = sites.map(({ site, metres }) => {
    const where = `${metres === null ? "" : esc(distanceText(lang, metres))}${chargingMapPart(lang, site)}`;
    return `<li>${chargingBlockHtml(lang, site, now, where, site.slug === null ? null : energyPath("charging", lang, site.slug))}</li>`;
  });
  return { items, unknown: sites.some(showsUnknown) };
}

/** What a page's filter makes of the card. */
type Filtered = {
  readonly from: BlockRead;
  readonly view: ChargingView;
  /** Whether the read held the whole circle: only then are its counts right, and the bar stands. */
  readonly whole: boolean;
};
/**
 * The filter over a circle read whole; over one that was not, a choice is the API's narrowed read, the page's rule for
 * the rest. Null: nothing to filter (the circle was not read, or not whole with nothing chosen).
 */
export function filteredOf(ev: PlaceChargingFilter, own: OwnSite | null): Filtered | null {
  const rowsOf = (r: BlockRead | null | undefined): readonly Row[] | null => (Array.isArray(r?.data) ? objs(r.data) : null);
  const whole = Array.isArray(ev.circle?.data) && ev.circle.data.length < ev.limit;
  const from = whole ? ev.circle : isChargingFiltered(ev.filter) ? (ev.narrowed ?? null) : null;
  const rows = rowsOf(from);
  return from === null || rows === null ? null : { from, view: chargingViewOf(withoutOwnSite(rows, own), ev.filter, CHARGING_CARD_RADIUS_M), whole };
}

/** What the card lists the nearest sites of. */
type Listed = {
  readonly from: BlockRead;
  readonly among: readonly Row[];
  /** The filter that chose them; null: none is set. */
  readonly chosen: ChargingView | null;
  /** Whether a card without a row owes every source of the answer: not when the page's own site was a row of it. */
  readonly creditsAll: boolean;
};
function listedOf(r: BlockRead | null, filtered: Filtered | null, own: OwnSite | null): Listed | null {
  if (filtered !== null && isChargingFiltered(filtered.view.filter)) return { from: filtered.from, among: filtered.view.shown, chosen: filtered.view, creditsAll: true };
  if (!Array.isArray(r?.data)) return null;
  const rows = objs(r.data);
  const among = withoutOwnSite(rows, own);
  return { from: r, among, chosen: null, creditsAll: among.length === rows.length };
}

const ANCHOR = "pcard-charging";
const filterHtml = (lang: Lang, f: Filtered | null, now: Date): string => (f?.whole === true ? chargingSummaryHtml(lang, f.view) + chargingFilterBarHtml(lang, f.view, ANCHOR) + chargingFilterSummaryHtml(lang, f.view, now) : "");

function chargingCard(lang: Lang, r: BlockRead | null, now: Date, own: OwnSite | null, ev: PlaceChargingFilter | undefined, fold: boolean): CardView {
  const c = BLOCKS_COPY[lang].place;
  const filtered = ev === undefined ? null : filteredOf(ev, own);
  const listed = listedOf(r, filtered, own);
  if (listed === null) return failedView(lang);
  const { from, chosen } = listed;
  const shown = withinRing(listed.among, PLACE_SHOWN);
  const d = ring(lang, shown?.ringM ?? CHARGING_CARD_RADIUS_M);
  const bar = filterHtml(lang, filtered, now);
  if (shown === null) {
    const none = chosen === null ? lead(fill(c.none, { d, list: c.title.charging })) + bar : lead(fill(c.ring, { d })) + bar + chargingNoMatchHtml(lang, chosen, ANCHOR);
    return { state: "none", body: none + staleHtml(lang, from, now), credits: footOf(lang, from, [], listed.creditsAll) };
  }
  const { items, unknown } = chargingItems(lang, shown.rows, now);
  return { state: "rows", body: lead(fill(c.ring, { d })) + bar + cardList(anchored("charging", items), fold) + (unknown ? note(c.charging.unknownNote) : "") + staleHtml(lang, from, now), credits: footOf(lang, from, shown.rows, false) };
}

/** The sites of the card's own read in the order they are listed. */
const markedRows = (r: BlockRead, own: OwnSite | null): readonly Row[] => chargingOrder(withinRing(withoutOwnSite(objs(r.data), own), PLACE_SHOWN)?.rows ?? []).map(({ x }) => x);

export const CHARGING = placeCard({
  ...cardWords("charging"),
  ...watchWords("charging"),
  icon: "🔌",
  refresh: "states",
  asks: ["charging"],
  view: ({ charging }, c) => {
    const v = chargingCard(c.lang, charging, c.now, c.ownCharging ?? null, c.chargingFilter, c.fold);
    return { ...v, body: v.body + energyPageLink("charging", c) };
  },
  fresh: ({ charging }, c) => ageOf(charging, c),
  ringM: PLACE_RINGS_M.charging,
  map: { rank: 5, marks: ({ charging }, c) => (charging === null ? [] : rowMarks(c, "charging", "charging", charging, markedRows(charging, c.ownCharging ?? null), { name: (x) => str(x["name"]) ?? str(x["operator"]) })) },
});
