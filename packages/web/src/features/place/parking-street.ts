/**
 * The city's coach places and on-street bays around the point (`meta.around.roadContext`), blocks of the parking card
 * under their own credit: never one of the car parks, and never said to be free.
 */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { capital, listDates, quoteHtml, whereHtml } from "../../blocks/context-block.js";
import { BLOCKS_COPY, fill, pluralWith } from "../../blocks/copy.js";
import { creditsFor } from "../../blocks/motorway-layers.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { coachParkingFactsOf, parkingTimesText, streetParkingFactsOf } from "../../lib/parking-context.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { list } from "./card.js";
import type { Row } from "./parts.js";
import { familiesOf } from "./rows.js";

/** The radius the API counts a city's on-street bays in. */
const STREET_BAYS_RADIUS_M = 300;

const KINDS = ["coach_parking", "street_parking"] as const;
type StreetKind = (typeof KINDS)[number];
const isStreetKind = (k: unknown): k is StreetKind => (KINDS as readonly unknown[]).includes(k);

const figure = (lang: Lang, n: number): string => numberFormat(lang).format(n);
const factsIn = (x: Row): Row => (isObj(x["facts"]) ? x["facts"] : {});

/** A coach place's words. The city's German remark (fees, hours, longest stay) is quoted on every page, marked as German. */
function coachWordsHtml(lang: Lang, x: Row): string {
  const c = BLOCKS_COPY[lang].place;
  const f = coachParkingFactsOf(str(x["detail"]), factsIn(x));
  return [
    esc(c.rc.coach.variant[x["variant"] === "stop_only" ? "stop_only" : "parking"]),
    ...(f.coaches === null ? [] : [esc(pluralWith(lang, c.rc.coach.coaches, f.coaches, { n: figure(lang, f.coaches) }))]),
    ...(f.remark === null ? [] : [quoteHtml(lang, c.said.city, f.remark)]),
  ].join("; ");
}

/** What is stated of the bays of a street: their rules with the hours, the longest stay, the vehicles, their number. */
export function streetWords(lang: Lang, x: Row): readonly string[] {
  const c = BLOCKS_COPY[lang].place.rc.streetParking;
  const f = streetParkingFactsOf(str(x["variant"]), factsIn(x), num(x["partsInside"]));
  return [
    ...f.rules.map(({ rule, times }) => (times === null ? c.rule[rule] : `${c.rule[rule]} ${times === "unreadable" ? `(${c.unreadable})` : parkingTimesText(times, c.days)}`)),
    ...(f.maxMinutes === null ? [] : [fill(c.maxStay, { min: figure(lang, f.maxMinutes) })]),
    ...(f.vehicles === null ? [] : [f.vehicles.map((v) => c.vehicles[v]).join(", ")]),
    pluralWith(lang, c.bays, f.bays, { n: figure(lang, f.bays) }),
  ];
}

/**
 * The closing words of a block, each a sentence. For the bays: how many the radius holds (`total`, where the answer says
 * it), that a line may not be its whole street, that no occupancy is published; for both that the signs on site bind.
 */
export function closingWords(lang: Lang, kind: StreetKind, total: number | null): string {
  const { coach, streetParking: c } = BLOCKS_COPY[lang].place.rc;
  const said = kind === "coach_parking" ? [coach.onSite] : [...(total === null ? [] : [pluralWith(lang, c.inRadius, total, { n: figure(lang, total), m: figure(lang, STREET_BAYS_RADIUS_M) })]), c.partial, c.noOccupancy, c.onSite];
  return said.map((t) => `${capital(lang, t)}.`).join(" ");
}

function blockHtml(lang: Lang, kind: StreetKind, rows: readonly Row[]): string {
  const dates = listDates(lang, rows);
  const items = rows.map((x) => {
    const name = str(x["name"]);
    const words = kind === "coach_parking" ? coachWordsHtml(lang, x) : esc(streetWords(lang, x).join("; "));
    return `<li>${name === null ? "" : `${nameHtml(name)} `}(${words})${dates.row(x)}${whereHtml(lang, x)}</li>`;
  });
  return `<div><p class="pcard__subhead">${esc(BLOCKS_COPY[lang].place.rc.head[kind])}</p>${list(items, kind)}<p class="tile__note">${esc(closingWords(lang, kind, num(rows[0]?.["kindTotal"])))}</p>${dates.line}</div>`;
}

/** One block for each kind the answer holds, in its order, then the credits of all its entries; "" for none. */
export function streetParkingHtml(lang: Lang, r: BlockRead): string {
  const rows = objs(r.meta.around?.["roadContext"]);
  const kinds = [...new Set(rows.map((x) => x["kind"]))].filter(isStreetKind);
  if (kinds.length === 0) return "";
  return kinds.map((k) => blockHtml(lang, k, rows.filter((x) => x["kind"] === k))).join("") + creditsFor(lang, r, familiesOf(rows));
}
