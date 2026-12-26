/** The card of public transport: the nearest stops with what leaves there, their alerts, the coaches, the shared bikes. */
import { esc } from "@viafrei/design";
import { coachesHtml } from "./coaches.js";
import { type BlockRead, sourcesFoot, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { type Departure, departuresOf } from "../station/departures.js";
import { departuresTable, modeChipsHtml } from "../station/departures-table.js";
import { osmStationNoticeHtml } from "../../blocks/osm-station-notice.js";
import { stopAlertsHtml } from "../../blocks/place-alerts.js";
import { distanceText } from "../../blocks/place-fuel.js";
import type { PlaceMapMark } from "../../blocks/place-map.js";
import { type PlacePunctuality, placePunctualityOf, punctualityCredits, punctualityLeadHtml } from "../../blocks/place-punctuality.js";
import { sharingHtml } from "../../blocks/place-sharing.js";
import { departuresFold, lastPlannedOf } from "../../lib/card-more.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { stationPath } from "../../site/stations.js";
import { cardList, type CardContext, type CardView, cardWords, failedView, lead, placeCard, watchWords } from "./card.js";
import { pointAt } from "./cells.js";
import { ageOf, footLines, locationMap, ring, type Row } from "./parts.js";
import type { PlaceCardReads } from "./reads.js";
import { rowAnchor, rowMarks } from "./rows.js";
import { PLACE_RINGS_M } from "./rules.js";
import { stationLinks, stationSlugOf } from "./station-links.js";
import { equipmentHtml, stopEquipment } from "./stop-survey.js";

const STOP_MODES = ["rail", "sbahn", "subway", "tram", "bus"] as const;
type StopMode = (typeof STOP_MODES)[number];
/** A mode's badge: S and U are the signs themselves, the others a pictogram; each is read out by its full name. */
const MODE_SIGN: Readonly<Record<StopMode, { readonly cls: string; readonly sign: string; readonly isLetter: boolean }>> = {
  rail: { cls: "rail", sign: "🚆", isLetter: false },
  sbahn: { cls: "s", sign: "S", isLetter: true },
  subway: { cls: "u", sign: "U", isLetter: true },
  tram: { cls: "tram", sign: "🚊", isLetter: false },
  bus: { cls: "bus", sign: "🚌", isLetter: false },
};
function modeBadge(lang: Lang, m: StopMode): string {
  const { cls, sign, isLetter } = MODE_SIGN[m];
  return `<span class="pcard__mode pcard__mode--${cls}"><span aria-hidden="true"${isLetter ? ' translate="no"' : ""}>${sign}</span><span class="visually-hidden">${esc(BLOCKS_COPY[lang].place.stations.mode[m])}</span></span>`;
}

/** The minutes the answer's window spans (the boards' "next N minutes"); the API's default hour when it names none. */
export function windowMinutes(data: Row): number {
  const w = isObj(data["window"]) ? data["window"] : {};
  const [from, until] = [Date.parse(str(w["from"]) ?? ""), Date.parse(str(w["until"]) ?? "")];
  return until > from ? Math.round((until - from) / 60_000) : 60;
}

/** The stops of the card's circle, in the answer's order; null when the read failed. */
const stopsOf = (r: BlockRead | null): readonly Row[] | null => (isObj(r?.data) && Array.isArray(r.data["stops"]) ? objs(r.data["stops"]).filter((x) => (num(x["distanceM"]) ?? Infinity) <= PLACE_RINGS_M.stops) : null);

/** What an item says of a stop. */
type StopLine = {
  readonly name: string;
  /** Its station page: linked, or the page the card stands on; null for a stop only named. */
  readonly page: { readonly slug: string; readonly isHere: boolean } | null;
  /** The modes its listed departures carry. */
  readonly modes: readonly StopMode[];
  readonly metres: number | null;
  readonly departures: readonly Departure[];
  /** What the next departures are asked by, after the last one listed; null where nothing is listed or the answer names no stop to ask. */
  readonly next: { readonly at: string; readonly stop: string; readonly after: string } | null;
  readonly location: unknown;
};

/** `isLinked`: whether a station page is linked (`stationLinks`); `own`: the station whose page the card stands on. */
export function stopLine(x: Row, isLinked: (slug: string) => boolean, own: string | null): StopLine {
  const listed = objs(x["departures"]);
  const departures = departuresOf(x["departures"]);
  const slug = stationSlugOf(x);
  const [at, stop, after] = [pointAt(x), str(x["stopId"]), lastPlannedOf(listed)];
  return {
    name: str(x["name"]) ?? "",
    page: slug !== null && (slug === own || isLinked(slug)) ? { slug, isHere: slug === own } : null,
    modes: STOP_MODES.filter((m) => listed.some((d) => d["mode"] === m)),
    metres: num(x["distanceM"]),
    departures,
    next: departures.length === 0 || at === null || stop === null || after === null ? null : { at: `${at.lat.toFixed(6)},${at.lon.toFixed(6)}`, stop, after },
    location: x["location"],
  };
}

/** Metres walked in a minute. */
const WALK_M = 80;
function stopItem(lang: Lang, l: StopLine, k: number, now: Date, equipment: string): string {
  const s = BLOCKS_COPY[lang].place.stations;
  const name = nameHtml(l.name);
  const link = l.page === null ? name : `<a href="${esc(stationPath(lang, l.page.slug))}"${l.page.isHere ? ' aria-current="page"' : ""}>${name}</a>`;
  const here = l.page?.isHere === true ? ` <span class="pcard__here">${esc(s.here)}</span>` : "";
  const walk = l.metres === null ? "" : esc(`${distanceText(lang, l.metres)} · ${fill(s.walk, { w: Math.max(1, Math.ceil(l.metres / WALK_M)) })}`);
  const sub = [...l.modes.map((m) => modeBadge(lang, m)), walk].filter((t) => t !== "").join(" ");
  const board = l.departures.length === 0 ? "" : departuresTable(lang, l.departures, now);
  const more = l.next === null ? "" : departuresFold(lang, l.next.at, l.next.stop, l.next.after, 1);
  return `<li><span id="${rowAnchor("stations", k)}" class="pcard__stop">${link}${here}</span><span class="pcard__sub">${sub}${locationMap(lang, l.location)}</span>${board}${more}${equipment}</li>`;
}

/** The region's share of late trips: a figure stands over the stops, a read that failed is a note after them. */
function regionLead(lang: Lang, p: PlacePunctuality): { readonly before: string; readonly after: string; readonly attention: boolean } {
  const html = punctualityLeadHtml(lang, p);
  return p.kind === "figure" ? { before: html, after: "", attention: p.attention } : { before: "", after: html, attention: false };
}

/** The card on its German page: a place's own, or a station's; null for a point that is neither. */
const germanCard = (c: CardContext): string | null => {
  const page = c.slug !== null ? placePath("de", c.slug) : c.ownStation === undefined ? null : stationPath("de", c.ownStation);
  return page === null ? null : `${page}#pcard-stations`;
};

type StationReads = Pick<PlaceCardReads, "stops" | "coaches" | "punctKreis" | "punctLand">;
function stationsCard({ stops: r, coaches, punctKreis, punctLand }: StationReads, c: CardContext): CardView {
  const { lang, now } = c;
  const s = BLOCKS_COPY[lang].place.stations;
  const stops = stopsOf(r);
  if (r === null || stops === null) return failedView(lang, s.error, coachesHtml(lang, coaches, [], now));
  const d = ring(lang, PLACE_RINGS_M.stops);
  const region = placePunctualityOf(punctKreis, punctLand);
  const late = regionLead(lang, region);
  // the coaches and private trains, without a train that a stop lists too
  const rest = late.after + staleHtml(lang, r, now) + coachesHtml(lang, coaches, stops.flatMap((x) => objs(x["departures"])), now);
  const credits = (lines: string, credited: ReadonlySet<string>): string => sourcesFoot(lang, lines + punctualityCredits(lang, region, credited));
  const after = sharingHtml(lang, r, now);
  if (stops.length === 0) return { state: "none", body: late.before + lead(fill(s.none, { d })) + rest, credits: credits(footLines(lang, r), new Set(r.meta.attribution.map((a) => a.family))), attention: late.attention, after };

  const links = stationLinks(c.stations);
  const lines = stops.map((x) => stopLine(x, links.isLinked, c.ownStation ?? null));
  const equipment = stops.map((x) => stopEquipment(lang, x["survey"], x["facilities"], r.meta.attribution));
  const items = lines.map((l, k) => stopItem(lang, l, k, now, equipmentHtml(lang, equipment[k] ?? null)));
  const departures = lines.flatMap((l) => l.departures);
  const alerts = stopAlertsHtml(lang, r, now, germanCard(c));
  // the credits are the timetable's and each live feed's that spoke for a departure shown, the equipment's, the alerts'
  const families = [...stops.flatMap((x) => objs(x["departures"]).flatMap((y) => [y["sourceFamily"], y["realtimeSource"]])), ...equipment.flatMap((e) => e?.families ?? []), ...alerts.families].filter((f): f is string => typeof f === "string");
  // the match that alone decided a page linked here owes its notice, once
  const [owed] = stops.flatMap((x) => links.owes(stationSlugOf(x)) ?? []);
  return {
    state: "rows",
    body: late.before + lead(fill(s.lead, { d, m: windowMinutes(isObj(r.data) ? r.data : {}) })) + modeChipsHtml(lang, "stations", departures) + cardList(items, c.fold) + alerts.html + rest,
    credits: credits(footLines(lang, r, families.map((sourceFamily) => ({ sourceFamily }))), new Set(families)) + (owed === undefined ? "" : osmStationNoticeHtml(lang, r.meta, owed)),
    attention: late.attention || departures.some((x) => x.cancelled),
    after,
  };
}

/** The static timetable's family: a stop's position on the map is its; no delay colours the mark. */
const TIMETABLE_FAMILY = "delfi_static";
const stopMarks = (r: BlockRead | null, c: CardContext): readonly PlaceMapMark[] =>
  r?.meta.attribution.some((a) => a.family === TIMETABLE_FAMILY) === true ? rowMarks(c, "stations", "station", r, stopsOf(r) ?? [], { family: () => TIMETABLE_FAMILY }) : [];

export const STATIONS = placeCard({
  ...cardWords("stations"),
  ...watchWords("stations"),
  icon: "🚆",
  refresh: "departures",
  asks: ["stops", "coaches", "punctKreis", "punctLand"],
  view: stationsCard,
  fresh: ({ stops }, c) => ageOf(stops, c),
  ringM: PLACE_RINGS_M.stops,
  map: { rank: 6, marks: ({ stops }, c) => stopMarks(stops, c) },
  uncounted: true,
});
