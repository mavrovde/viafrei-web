/** The rows a further page of the parking card's lists holds (`parking-next.ts` writes the line that asks for them). */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../../api/cache.js";
import { type BlockRead, readBlock } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import type { Lang } from "../../site/pages.js";
import { note } from "./card.js";
import { atText } from "./cells.js";
import { parkingOf } from "./parking.js";
import { CARD, type ParkingAsk, parkingFold } from "./parking-next.js";
import { mappedItem, mappedOf, mappedShown } from "./parking-osm.js";
import { siteItems, sitesCredits } from "./parking-rows.js";
import { PLACE_LIMITS, PLACE_RINGS_M } from "./rules.js";

/** The most sites the API answers in one list. */
const SITES_MOST = 100;

const listOf = (items: readonly string[]): string => (items.length === 0 ? "" : `<ul class="pcard__list">${items.join("")}</ul>`);
const endHtml = (text: string): string => `<p class="pcard__note pager__end">${esc(text)}</p>`;

/** The sites after the first `from`: the answer states no page of its own, so the API's longest list is asked and cut here. */
function sitesStep(lang: Lang, ask: ParkingAsk, r: BlockRead & { readonly data: readonly unknown[] }, now: Date): string {
  const c = BLOCKS_COPY[lang];
  const all = parkingOf(r, null).sites?.rows ?? [];
  const to = ask.from + PLACE_LIMITS.parking;
  const rows = all.slice(ask.from, to);
  const { items, nearSource } = siteItems(lang, CARD, r, rows, now);
  const end = r.data.length < SITES_MOST ? endHtml(fill(c.pager.listEnd, { n: all.length })) : note(fill(c.place.parking.nearest, { n: all.length }));
  return listOf(items) + nearSource + (rows.length === 0 ? "" : sitesCredits(lang, r, rows, now)) + (all.length > to ? parkingFold(lang, { ...ask, from: to }, null) : end);
}
/** OpenStreetMap's car parks after the first `from` of the answer's page, and the line for the page after it. */
function mappedStep(lang: Lang, ask: ParkingAsk, r: BlockRead, now: Date): string | null {
  const m = mappedOf(r);
  if (m === null) return null;
  const { sites, ride } = parkingOf(r, null);
  const items = mappedShown(m, [...(sites?.rows ?? []), ...ride]).slice(ask.from).map((x) => mappedItem(lang, x, ask.at, now));
  return listOf(items) + (m.next !== null ? parkingFold(lang, { ...ask, from: 0, after: m.next }, null) : items.length === 0 ? endHtml(fill(BLOCKS_COPY[lang].pager.listEnd, { n: m.total ?? ask.from })) : "");
}

/** One step's rows; null when the read failed. */
export async function parkingStep(ask: ParkingAsk & { readonly lang: Lang }, o: { readonly cache: ApiCache; readonly timeoutMs: number; readonly now?: () => Date }): Promise<string | null> {
  const limit = ask.list === "sites" ? SITES_MOST : PLACE_LIMITS.parking;
  const r = await readBlock(o.cache, ask.lang, "/v1/parking-options", { at: atText(ask.at), radius_m: PLACE_RINGS_M.parking, limit, ...(ask.after === null ? {} : { osm_cursor: ask.after }) }, { timeoutMs: o.timeoutMs });
  if (r === null || !Array.isArray(r.data)) return null;
  const now = o.now?.() ?? new Date();
  return ask.list === "sites" ? sitesStep(ask.lang, ask, { ...r, data: r.data }, now) : mappedStep(ask.lang, ask, r, now);
}
