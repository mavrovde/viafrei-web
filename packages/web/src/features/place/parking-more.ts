/** The rows a further page of the parking card's lists holds (`parking-next.ts` writes the line that asks for them). */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../../api/cache.js";
import { type BlockRead, readBlock } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { note } from "./card.js";
import { atText } from "./cells.js";
import { parkingOf } from "./parking.js";
import { CARD, type ParkingAsk, parkingFold } from "./parking-next.js";
import { mappedItem, mappedOf, mappedShown } from "./parking-osm.js";
import { apartFrom, isRide, rideHtml } from "./parking-ride.js";
import { siteItems, sitesCredits } from "./parking-rows.js";
import { PLACE_LIMITS, PLACE_RINGS_M } from "./rules.js";

/** The most sites the API answers in one list. */
const SITES_MOST = 100;

const listOf = (items: readonly string[]): string => (items.length === 0 ? "" : `<ul class="pcard__list">${items.join("")}</ul>`);
const endHtml = (text: string): string => `<p class="pcard__note pager__end">${esc(text)}</p>`;

/**
 * The sites after the first `from`, then the share-alike database's rows after the first `ride`, in the block that credits
 * them: the API's longest list is asked and cut here, then the list after it, where the answer names one and all of this
 * one lay near enough to stand here. Every row stands in one step; a row of the database that is a listed site is left
 * out, as on the card.
 */
function sitesStep(lang: Lang, ask: ParkingAsk, r: BlockRead & { readonly data: readonly unknown[] }, now: Date): string {
  const c = BLOCKS_COPY[lang];
  const own = parkingOf(r, null).sites?.rows ?? [];
  const all = objs(r.data).filter(isRide);
  const rows = own.slice(ask.from, ask.from + PLACE_LIMITS.parking);
  const ride = all.slice(ask.ride, ask.ride + PLACE_LIMITS.parking - rows.length);
  const next = { ...ask, from: ask.from + rows.length, ride: ask.ride + ride.length };
  const { items, nearSource } = siteItems(lang, CARD, r, rows, now);
  const n = own.length + apartFrom(all, own).length;
  const after = own.length + all.length < r.data.length ? undefined : r.meta.nextCursor;
  // the number of all is known of a list that came in one answer alone
  const end = after !== undefined ? parkingFold(lang, { ...ask, from: 0, ride: 0, after }, null) : ask.after !== null ? endHtml(c.place.parking.end) : r.data.length < SITES_MOST ? endHtml(fill(c.pager.listEnd, { n })) : note(fill(c.place.parking.nearest, { n }));
  return (
    listOf(items) + nearSource + (rows.length === 0 ? "" : sitesCredits(lang, r, rows, now)) +
    rideHtml(lang, r, apartFrom(ride, own), now, listOf) +
    (own.length > next.from || all.length > next.ride ? parkingFold(lang, next, null) : end)
  );
}
/** OpenStreetMap's car parks after the first `from` of the answer's page, and the line for the page after it. The end has no number: the answer counts them before it joins those told twice. */
function mappedStep(lang: Lang, ask: ParkingAsk, r: BlockRead, now: Date): string | null {
  const m = mappedOf(r);
  if (m === null) return null;
  const { sites, ride } = parkingOf(r, null);
  const all = mappedShown(m, [...(sites?.rows ?? []), ...ride]);
  const items = all.slice(ask.from).map((x) => mappedItem(lang, x, ask.at, now));
  const words = BLOCKS_COPY[lang].place.parking;
  if (m.next !== null) return listOf(items) + parkingFold(lang, { ...ask, from: 0, after: m.next }, null);
  // an answer that counts none and is full holds the nearest alone
  if (m.total === null && m.rows.length >= PLACE_LIMITS.parking) return listOf(items) + note(fill(words.nearest, { n: all.length }));
  return listOf(items) + endHtml(words.end);
}

/** What the first rows were asked with (the place cards' own answer): the charging site near each, and its publisher's forecast. */
const INCLUDE = "nearest_charging,forecast";

/** One step's rows; null when the read failed. */
export async function parkingStep(ask: ParkingAsk & { readonly lang: Lang }, o: { readonly cache: ApiCache; readonly timeoutMs: number; readonly now?: () => Date }): Promise<string | null> {
  const limit = ask.list === "sites" ? SITES_MOST : PLACE_LIMITS.parking;
  const r = await readBlock(o.cache, ask.lang, "/v1/parking-options", { at: atText(ask.at), radius_m: PLACE_RINGS_M.parking, limit, ...(ask.list === "sites" ? { include: INCLUDE } : {}), ...(ask.after === null ? {} : { [ask.list === "sites" ? "cursor" : "osm_cursor"]: ask.after }) }, { timeoutMs: o.timeoutMs });
  if (r === null || !Array.isArray(r.data)) return null;
  const now = o.now?.() ?? new Date();
  return ask.list === "sites" ? sitesStep(ask.lang, ask, { ...r, data: r.data }, now) : mappedStep(ask.lang, ask, r, now);
}
