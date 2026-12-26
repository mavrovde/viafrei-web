/** What the service cards along the road share: a list's first page, a row's junction, and the rows a page keeps for a stretch or a position. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { junctionNameHtml } from "../../blocks/junction-name.js";
import { listHtml } from "../../blocks/motorway-card.js";
import { keptOf, type PageYou, youListHtml } from "../../blocks/motorway-you.js";
import { pointOf } from "../../blocks/osm-near.js";
import { lineHtml, PAGE_ROWS, phonePage } from "../../lib/card-rows.js";
import { isObj, nonBlank } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";

/** A junction of the road (`listMotorways`), the one an API row names or the nearest to it. */
export type LayerJunction = { readonly number: string | null; readonly name: string; readonly lat: number; readonly lon: number };

/** The most rows a list shows before the rest folds behind "Show all N": every list's first page (`WEB_FOLD_CARD_ROWS`). */
export const CARD_FIRST = PAGE_ROWS;

/** Today's `listWithMore`: the first rows, the rest behind a `<details>` that opens with no script. */
export function listMore(lang: Lang, lis: readonly string[], first = CARD_FIRST, cls: string | null = null): string {
  // `cls`: a card's second list (OpenStreetMap's rows) in a list of its own class, which the card pager never reads as the card's
  const ul = (rows: readonly string[]): string => (cls === null ? listHtml(rows) : `<ul class="${cls}">${rows.join("")}</ul>`);
  // a card's own list gets a phone's page from the pager (`pageCard`), which reads its rows again
  const page = cls === null ? { rows: lis.slice(0, first).join(""), hidden: "", fold: "", lifted: "" } : phonePage(lang, lis.slice(0, first), lis.length > first);
  if (lis.length <= first) return ul([page.rows]) + page.fold;
  return `${ul([page.rows])}<details class="pcard__more mwk__more"><summary class="pcard__moresum">${lineHtml(lang, esc(fill(BLOCKS_COPY[lang].mw.cards.showAll, { n: lis.length })), page.hidden)}</summary><div class="pcard__morebody">${ul(lis.slice(first))}</div></details>${page.lifted}`;
}

/** A card's list of `sites` as their rows `lis`: on a page rendered for a position in the travel order around it (D13), else as given. */
export function travelList(lang: Lang, you: PageYou | null, kind: "parking" | "charging", key: string, sites: readonly Record<string, unknown>[], lis: readonly string[]): string {
  if (you === null) return listMore(lang, lis);
  const along = new Map(keptOf(you, kind, sites.map(rowRef(key))).map((k) => [k.i, k.d] as const));
  return youListHtml(lang, you, lis.map((li, k) => ({ li, d: along.get(k) ?? null })));
}

/** The junction nearest a point (a parking row names none): the road's own junction list, flat-earth distance. */
export function nearestJunction<J extends LayerJunction>(js: readonly J[], at: { readonly lat: number; readonly lon: number } | null): J | null {
  if (at === null) return null;
  const k = Math.cos((at.lat * Math.PI) / 180);
  let best: J | null = null;
  let d = Infinity;
  for (const j of js) {
    const e = (j.lat - at.lat) ** 2 + ((j.lon - at.lon) * k) ** 2;
    if (e < d) {
      d = e;
      best = j;
    }
  }
  return best;
}

/** "at AS Pocking", or "along the road" when no junction is known (today's `atJunction`). */
export function atJunctionHtml(lang: Lang, j: LayerJunction | null): string {
  const c = BLOCKS_COPY[lang].mw.parking;
  return j === null ? esc(c.along) : esc(fill(c.at, { junction: "\u0000" })).replace("\u0000", () => junctionNameHtml(lang, j.name));
}

/** A row's id (by the read's own key) and point, as `keptOf` reads them. */
const rowRef =
  (key: string) =>
  (x: Record<string, unknown>): { readonly id: string | null; readonly at: { readonly lat: number; readonly lon: number } | null } => ({ id: nonBlank(x[key]), at: pointOf(x["location"]) ?? null });

/**
 * A render for a radius (`PageYou`): the parking and charging reads keep exactly the rows the around answer lists, by
 * their ids (#901: the cards then count what the around block counts); OpenStreetMap's car parks, which the answer does
 * not name, by the answer's own rule. With no position the reads are as read.
 */
export function youReadsOf(you: PageYou | null, parking: BlockRead | null, carParks: BlockRead | null, charging: BlockRead | null): { readonly parking: BlockRead | null; readonly carParks: BlockRead | null; readonly charging: BlockRead | null } {
  if (you === null) return { parking, carParks, charging };
  const keep = (rows: readonly Record<string, unknown>[], kind: "parking" | "charging" | null, key: string): Record<string, unknown>[] => {
    const kept = new Set(keptOf(you, kind, rows.map(rowRef(key))).map((k) => k.i));
    return rows.filter((_, i) => kept.has(i));
  };
  const p = parking === null || !Array.isArray(parking.data) ? parking : { ...parking, data: keep(parking.data.filter(isObj), "parking", "id") };
  const cp = carParks === null || !isObj(carParks.data) || !Array.isArray(carParks.data["carParks"]) ? carParks : { ...carParks, data: { ...carParks.data, carParks: keep(carParks.data["carParks"].filter(isObj), null, "id") } };
  const ch = charging === null || !isObj(charging.data) || !Array.isArray(charging.data["sites"]) ? charging : { ...charging, data: { ...charging.data, sites: keep(charging.data["sites"].filter(isObj), "charging", "siteId") } };
  return { parking: p, carParks: cp, charging: ch };
}

/**
 * The layer reads of a page rendered for a stretch (an exit page's one junction, or the address's from/to): only the
 * rows whose nearest junction lies inside it (today's `inStretch`, #901's one rule); unchanged for the whole road.
 */
export function stretchReadsOf(
  ids: ReadonlySet<string> | null,
  js: readonly (LayerJunction & { readonly id: string })[],
  parking: BlockRead | null,
  carParks: BlockRead | null,
  charging: BlockRead | null,
): { readonly parking: BlockRead | null; readonly carParks: BlockRead | null; readonly charging: BlockRead | null } {
  if (ids === null || js.length === 0) return { parking, carParks, charging };
  const inside = (x: Record<string, unknown>): boolean => {
    const j = nearestJunction(js, pointOf(x["location"]));
    return j !== null && ids.has(j.id);
  };
  const p = parking === null || !Array.isArray(parking.data) ? parking : { ...parking, data: parking.data.filter(isObj).filter(inside) };
  const cp = carParks === null || !isObj(carParks.data) || !Array.isArray(carParks.data["carParks"]) ? carParks : { ...carParks, data: { ...carParks.data, carParks: carParks.data["carParks"].filter(isObj).filter(inside) } };
  const ch = charging === null || !isObj(charging.data) || !Array.isArray(charging.data["sites"]) ? charging : { ...charging, data: { ...charging.data, sites: charging.data["sites"].filter(isObj).filter(inside) } };
  return { parking: p, carParks: cp, charging: ch };
}
