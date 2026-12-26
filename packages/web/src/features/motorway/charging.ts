/**
 * The charging card along a motorway (`mwk-charging`): each site the shared charging block, the junction it is at in its head.
 * Each row's anchor (`mw-ch<i>`) is the map mark's.
 */
import { esc } from "@viafrei/design";
import { type ChargingFilter, chargingFilterBarHtml, chargingFilterSummaryHtml, chargingNoMatchHtml, chargingViewOf, isChargingFiltered } from "../../blocks/charging-filter-bar.js";
import { chargingBlockHtml, type Point, type PointState, type Site } from "../../blocks/charging-page.js";
import { atOf, berlinWhen, type BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { mapPart } from "../../blocks/map-app.js";
import { cardErrorHtml, cardHtml, type CardRetry, freshHtml } from "../../blocks/motorway-card.js";
import { chargingGapHtml } from "../../blocks/motorway-charging-gap.js";
import type { RoadJunction } from "../../blocks/motorway-first.js";
import { keptOf, type PageYou, youListHtml } from "../../blocks/motorway-you.js";
import { pointOf } from "../../blocks/osm-near.js";
import { creditsFor } from "../../shared/answer-credits.js";
import { arr, isObj, nonBlank, num } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { atJunctionHtml, type LayerJunction, listMore, rowRef } from "./layer-rows.js";

/** A site of `listMotorwayCharging` as the shared charging block reads one: its points by the answer's own tally. */
function chargingSiteOf(v: Record<string, unknown>): Site | null {
  const id = nonBlank(v["siteId"]);
  const family = nonBlank(v["sourceFamily"]);
  if (id === null || family === null) return null;
  const a = isObj(v["address"]) ? v["address"] : {};
  const at = pointOf(v["location"]);
  const st = isObj(v["status"]) ? v["status"] : null;
  const total = num(v["points"]) ?? num(st?.["total"]) ?? 0;
  const maxKw = num(v["maxPowerKw"]);
  const seen = nonBlank(st?.["observedAt"]);
  const when = seen === null ? null : new Date(seen);
  const counts: readonly [PointState, number][] = st === null ? [] : [["available", num(st["free"]) ?? 0], ["occupied", num(st["occupied"]) ?? 0], ["out_of_order", num(st["outOfOrder"]) ?? 0], ["stale", num(st["stale"]) ?? 0]];
  const published: Point[] = counts.flatMap(([state, n]) => Array.from({ length: n }, (): Point => ({ state, at: when, maxKw, plugs: [], published: true, prices: null })));
  const rest: Point[] = Array.from({ length: Math.max(0, total - published.length) }, (): Point => ({ state: "unknown", at: null, maxKw, plugs: [], published: st !== null, prices: null }));
  const last = nonBlank(v["lastPublishedAt"]);
  return {
    id,
    slug: null,
    name: nonBlank(v["name"]),
    operator: nonBlank(v["operator"]),
    lat: at?.lat ?? null,
    lon: at?.lon ?? null,
    street: nonBlank(a["street"]),
    number: nonBlank(a["number"]),
    postcode: nonBlank(a["postcode"]),
    city: nonBlank(a["city"]),
    points: [...published, ...rest],
    family,
    bay: null,
    ended: v["sourceEnded"] === true ? { lastBodyAt: last === null ? null : new Date(last) } : null,
    // `listMotorwayCharging` does not state it
    published: null,
  };
}

/** The charging card: the read's time, each site the shared block with its junction, the free ones first over the cap. */
/** How far from a junction or service area a charger is "at" it: the radius the filter's lines name (the main app's `CHARGING_ANCHOR_M`). */
const MOTORWAY_CHARGING_ANCHOR_M = 600;

/**
 * #1081 on a road (prod 0.11.7's motorway charging card): the filter bar over the road's chargers. `circle` is the
 * road's unfiltered read when a choice narrowed the card's own (null: the card's read is the circle).
 */
export type MotorwayChargingBar = { readonly filter: ChargingFilter; readonly circle: BlockRead | null };

/**
 * The road's chargers as the filter bar reads a site (`chargingViewOf`, the charging-options shape): the road's answer
 * states each site's points, their most power and the status counts, so every point carries that power and a state
 * from the counts; it names the site's plugs (`plugs`, not each point's), so every point carries them and the bar
 * offers the plug boxes the road's sites hold.
 */
function barRowOf(x: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  const st = isObj(x["status"]) ? x["status"] : null;
  const total = num(x["points"]) ?? num(st?.["total"]) ?? 0;
  const observedAt = nonBlank(st?.["observedAt"]);
  const stale = st?.["stale"] === true;
  const states: string[] = st === null ? [] : [
    ...Array<string>(num(st["free"]) ?? 0).fill(stale ? "stale" : "available"),
    ...Array<string>(num(st["occupied"]) ?? 0).fill(stale ? "stale" : "occupied"),
    ...Array<string>(num(st["outOfOrder"]) ?? 0).fill(stale ? "stale" : "out_of_order"),
  ];
  const connectors = arr(x["plugs"]).flatMap((p) => (typeof p === "string" ? [{ type: p }] : []));
  const chargePoints = Array.from({ length: Math.max(total, states.length) }, (_, k) => ({
    maxPowerKw: num(x["maxPowerKw"]),
    connectors,
    availability: states[k] === undefined ? null : { state: states[k], observedAt },
  }));
  return { operator: x["operator"] ?? null, chargePoints };
}

/** `road`: the whole road's junctions, for the longest stretch without a fast charger; null on a stretch's, an exit's or a position's page. */
export function chargingCard(lang: Lang, r: BlockRead | null, now: Date, you: PageYou | null = null, bar?: MotorwayChargingBar, retry?: CardRetry, road: readonly RoadJunction[] | null = null): string {
  const c = BLOCKS_COPY[lang].mw;
  const title = c.cards.kind.charging;
  if (r === null) return cardHtml(lang, "charging", title, null, "", cardErrorHtml(lang, c.charging.error, retry), retry === undefined ? {} : { retry });
  if (!isObj(r.data) || !Array.isArray(r.data["sites"])) return cardHtml(lang, "charging", title, null, freshHtml(lang, r, now), `<p class="motorway__error">${esc(c.charging.error)}</p>`);
  const all = r.data["sites"].filter(isObj).flatMap((x, i) => {
    const s = chargingSiteOf(x);
    return s === null ? [] : [{ s, x, i }];
  });
  // every site is listed (prod 2026-12-15: a whole road's card stopped at 40 of 221), the card pager folding the rest
  const shown = all;
  const circle = bar === undefined ? null : (bar.circle ?? r);
  const view = bar === undefined || circle === null || !isObj(circle.data) ? null : chargingViewOf(arr(circle.data["sites"]).filter(isObj).map(barRowOf), bar.filter, MOTORWAY_CHARGING_ANCHOR_M);
  // the bar submits to this page (the filtered page is a person's choice, kept by nobody), over the road's read note
  const barHtml = view === null ? "" : chargingFilterBarHtml(lang, view, "mwk-charging") + chargingFilterSummaryHtml(lang, view, now);
  const lead = `${barHtml}<p class="motorway__note">${esc(fill(c.charging.read, { t: berlinWhen(lang, atOf(r), now) }))}</p>`;
  if (shown.length === 0) {
    const none = view !== null && isChargingFiltered(view.filter) ? chargingNoMatchHtml(lang, view, "mwk-charging") : `<p class="motorway__none">${esc(c.charging.none)}</p>`;
    return cardHtml(lang, "charging", title, 0, freshHtml(lang, r, now), `${lead}${none}`);
  }
  const rows = shown.map(({ s, x, i }) => {
    const j = isObj(x["junction"]) ? (x["junction"] as unknown as LayerJunction) : null;
    return `<li id="mw-ch${String(i)}">${chargingBlockHtml(lang, s, now, atJunctionHtml(lang, j) + mapPart(lang, s.lat, s.lon))}</li>`;
  });
  const unknown = shown.some(({ s }) => s.ended === null && s.points.some((p) => p.state === "unknown")) ? `<p class="motorway__note">${esc(BLOCKS_COPY[lang].place.charging.unknownNote)}</p>` : "";
  const families = new Set(shown.flatMap(({ s, x }) => [s.family, ...arr(x["alsoFamilies"]).filter((f): f is string => typeof f === "string")]));
  // over every site of the road alone: a filtered list says neither the longest stretch nor "none"
  const gap = road === null || you !== null || (bar !== undefined && isChargingFiltered(bar.filter)) ? "" : chargingGapHtml(lang, road, shown.map(({ x }) => x));
  const alongOf = you === null ? null : new Map(keptOf(you, "charging", shown.map(({ x }) => x).map(rowRef("siteId"))).map((k) => [k.i, k.d] as const));
  const list = you === null || alongOf === null ? listMore(lang, rows) : youListHtml(lang, you, rows.map((li, k) => ({ li, d: alongOf.get(k) ?? null })));
  return cardHtml(lang, "charging", title, rows.length, freshHtml(lang, r, now), lead + list + gap, { foot: unknown + creditsFor(lang, r, families) });
}

/** Today's fast charger: at least this power, kW (its `FAST_KW`). */
export const FAST_KW = 150;

/** The fast chargers today's assistant example names: how many, the most powerful one (first in road order on a tie), and the sources of every site counted. */
export function fastChargingOf(r: BlockRead | null): { readonly n: number; readonly label: string; readonly junction: LayerJunction | null; readonly maxKw: number; readonly families: ReadonlySet<string> } | null {
  if (r === null || !isObj(r.data)) return null;
  const fast = arr(r.data["sites"])
    .filter(isObj)
    .filter((x) => (num(x["maxPowerKw"]) ?? 0) >= FAST_KW);
  const first = [...fast].sort((a, b) => (num(b["maxPowerKw"]) ?? 0) - (num(a["maxPowerKw"]) ?? 0))[0];
  if (first === undefined) return null;
  const address = isObj(first["address"]) ? [nonBlank(first["address"]["street"]), nonBlank(first["address"]["city"])].filter((t) => t !== null).join(", ") : "";
  const label = nonBlank(first["name"]) ?? nonBlank(first["operator"]) ?? address;
  return { n: fast.length, label, junction: isObj(first["junction"]) ? (first["junction"] as unknown as LayerJunction) : null, maxKw: num(first["maxPowerKw"]) ?? 0, families: new Set(fast.flatMap((x) => nonBlank(x["sourceFamily"]) ?? [])) };
}
