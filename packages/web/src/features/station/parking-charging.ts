/** The card of the car parks and the charging sites within a walk of the station. */
import { esc } from "@viafrei/design";
import { type ChargingFilter, chargingFilterBarHtml, chargingFilterSummaryHtml, chargingNoMatchHtml, chargingSummaryHtml, chargingViewOf, NO_CHARGING_FILTER } from "../../blocks/charging-filter-bar.js";
import { type BlockRead, creditedFamilies, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { lineHtml, phonePage } from "../../lib/card-rows.js";
import { isObj, num } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { chargingItems } from "../place/charging.js";
import { parkingRow } from "../place/parking-rows.js";
import { card, footOf, headSign, leadP, noteP, type Row } from "./card-parts.js";
import { STATION_AROUND_ROWS, STATION_CHARGING_CIRCLE, STATION_PARKING_CHARGING_M } from "./rules.js";

/**
 * A half's list (review of #200, the all-cards rule): its first `STATION_AROUND_ROWS` rows open, every other row in a
 * fold under "Alle n zeigen", so the card lists each site it read and none is held back.
 */
function aroundListHtml(lang: Lang, items: readonly string[]): string {
  const open = items.slice(0, STATION_AROUND_ROWS);
  const rest = items.slice(STATION_AROUND_ROWS);
  const page = phonePage(lang, open, rest.length > 0);
  const fold = rest.length === 0 ? "" : `<details class="pcard__more"><summary class="pcard__moresum">${lineHtml(lang, esc(fill(BLOCKS_COPY[lang].mw.cards.showAll, { n: items.length })), page.hidden)}</summary><ul class="pcard__list">${rest.join("")}</ul></details>`;
  return `<ul class="pcard__list">${page.rows}</ul>${fold}${page.fold}${page.lifted}`;
}
/** A list's rows within the ring; null when the read failed or its answer is no list. */
const ringRows = (r: BlockRead | null): readonly Row[] | null => (r === null || !Array.isArray(r.data) ? null : r.data.filter(isObj).filter((x) => (num(x["distanceM"]) ?? Infinity) <= STATION_PARKING_CHARGING_M));

/**
 * Parking and charging (today's live `aroundCard`): the car parks and the charging sites within 500 m of the station
 * (`listParkingOptions`, `listChargingOptions`), each half under its heading in the place cards' own words; a half with
 * nothing held says so with its radius, a half whose read failed says the place card's error sentence. Both halves
 * holding nothing, no card (a card naming no row would carry no credit), as today.
 */
export function parkingChargingCard(lang: Lang, parking: BlockRead | null, charging: BlockRead | null, now: Date, ev: ChargingFilter = NO_CHARGING_FILTER, filtered: BlockRead | null = null): string {
  const k = BLOCKS_COPY[lang].station.parkingCharging;
  const c = BLOCKS_COPY[lang].place;
  const d = distanceText(lang, STATION_PARKING_CHARGING_M);
  const parkRows = ringRows(parking);
  const chargeRows = ringRows(charging);
  if (parkRows?.length === 0 && chargeRows?.length === 0) return "";
  const parkingBody = (rows: readonly Row[]): HalfBody => {
    const note = rows.some((x) => x["termsRequired"] === true) ? `<p class="pcard__note">${esc(c.parking.noLive)}</p>` : "";
    return { html: aroundListHtml(lang, rows.map((x) => parkingRow(lang, "parking", x))) + note, shown: rows };
  };
  const parkingHtml = aroundHalf(lang, now, { title: c.title.parking, none: fill(k.noParking, { d }), r: parking, rows: parkRows }, parkingBody);
  const chargingHtml = aroundHalf(lang, now, { title: c.title.charging, none: fill(k.noCharging, { d }), r: charging, rows: chargeRows }, (rows) => chargingHalfHtml(lang, rows, charging, ev, now, filtered));
  const signOf = parking ?? charging;
  return card(lang, "around", k.title, leadP(fill(k.lead, { d })) + parkingHtml + chargingHtml, "", false, signOf === null ? "" : headSign(lang, signOf, now));
}

/** A half's body: its rows, and the read they came from when it is not the half's own (the API's filtered read). */
type HalfBody = { readonly html: string; readonly shown: readonly Row[]; readonly from?: BlockRead };
/** One half under its head: the place card's error when not read, its "none within" sentence, or its rows and their credits. */
function aroundHalf(lang: Lang, now: Date, h: { readonly title: string; readonly none: string; readonly r: BlockRead | null; readonly rows: readonly Row[] | null }, body: (rows: readonly Row[]) => HalfBody): string {
  const head = `<section class="stlive__around"><h3 class="stlive__subhead">${esc(h.title)}</h3>`;
  if (h.r === null || h.rows === null) return head + noteP(BLOCKS_COPY[lang].place.error) + `</section>`;
  if (h.rows.length === 0) return head + noteP(h.none) + staleHtml(lang, h.r, now) + `</section>`;
  const b = body(h.rows);
  const foot = b.shown.length === 0 ? "" : `<footer class="pcard__foot">${footOf(lang, b.from ?? h.r, [...creditedFamilies(b.from ?? h.r, b.shown)])}</footer>`;
  return head + b.html + staleHtml(lang, h.r, now) + foot + `</section>`;
}

/** The read held the whole circle: fewer sites than it asked for. */
const wholeCircle = (r: BlockRead | null): boolean => r !== null && Array.isArray(r.data) && r.data.length < STATION_CHARGING_CIRCLE;

/**
 * The charging half's body (today's `chargingPiece`): the circle's summary line, the filter bar and what it did, then
 * the sites it keeps (the nearest `STATION_AROUND_ROWS` open, the rest in the fold), or the sentence that none matches and the way back. The
 * summary and the bar count the circle's sites, so they stand only when the read held all of them.
 */
function chargingHalfHtml(lang: Lang, rows: readonly Row[], r: BlockRead | null, ev: ChargingFilter, now: Date, filtered: BlockRead | null = null): HalfBody {
  const c = BLOCKS_COPY[lang].place;
  const whole = wholeCircle(r);
  // a circle one read does not hold: the filter is the API's (the read narrowed to it), then the page's for the rest
  const narrowed = !whole && filtered !== null && Array.isArray(filtered.data) ? filtered.data.filter(isObj) : null;
  const v = narrowed === null ? chargingViewOf(rows, whole ? ev : NO_CHARGING_FILTER, STATION_PARKING_CHARGING_M) : chargingViewOf(narrowed, ev, STATION_PARKING_CHARGING_M);
  const anchor = "pcard-station-around";
  const intro = whole ? chargingSummaryHtml(lang, v) + chargingFilterBarHtml(lang, v, anchor) + chargingFilterSummaryHtml(lang, v, now) : "";
  if (v.shown.length === 0) return { html: intro + chargingNoMatchHtml(lang, v, anchor), shown: [] };
  const shown = v.shown;
  const x = chargingItems(lang, shown, now);
  const note = x.unknown ? `<p class="pcard__note">${esc(c.charging.unknownNote)}</p>` : "";
  return { html: intro + aroundListHtml(lang, x.items) + note, shown, ...(narrowed === null || filtered === null ? {} : { from: filtered }) };
}
