/**
 * The shared place cards from viafrei-api (viafrei-web#13): the "around here" card set of the place page
 * and the exit page (`exit`), and later the station page. The main app writes them in its
 * digest (`presentation/place-tiles.ts` over `cards/*`); here each card reads one released operation at the place's
 * point (`at=`) and the site writes every word around the answer's codes and numbers (`BLOCKS_COPY[lang].place`, the
 * main app's words unchanged).
 *
 * The cards, in the main app's order: the Ampel (the worse of `listRoadConditions`'s and `getWeatherRisk`'s lamps, a
 * read that failed a yellow reason of its own), the DWD warnings, public transport (`listStopBoards`: the nearest stops
 * with their next departures, each stop's board the station page's board), fuel (the frame
 * only: its prices are the person-gated fragment, `place-fuel.ts`), parking and lorry parking (`listParkingOptions`),
 * roads (`listRoadConditions`, each row the shared entry), the motorways (`listNearby`'s junctions), charging
 * (`listChargingOptions`), the everyday needs (`listNearby`'s needs), the neighbouring towns
 * (`listNeighbouringPlaces`, place pages only) and the planned speed enforcement (`listSpeedCameras`).
 *
 * Each card has its outcomes: rows; its own "none" sentence when the answer is empty; the stale line when the site's
 * cache kept the answer past its life; the error sentence when the API did not answer or the answer does not hold.
 * Every credit line is the answer's own (`meta.attribution`), printed beside the rows it covers. No Tankerkönig datum
 * is ever read here: the fuel card is its frame, and the page's script asks the prices for a person's view.
 *
 * viafrei-web#110: every card that is no error card asks its question to the reader's AI assistant under its rows
 * (`pcard__ask`, the digest's `card()` words), the cards an assistant can also watch a second line, then the "only with
 * ViaFrei connected" note; `lib/place-asks.ts` puts a live answer under the first line of the cards it answers.
 */
import { limitsUnsaidHtml } from "./work-facts.js";
import { creditTextOf, isWarningsFamily } from "../site/summary-credit.js";
import { nearbyStrategies, NO_STRATEGIES, strategiesHtml, strategyFamilies } from "./motorway-strategies.js";
import { PAGE_ROWS, pagedRows } from "../lib/card-rows.js";
import { amenitiesHtml, amenityChipsHtml } from "./parking-amenities.js";
import { foldRoadSites, siteSituation } from "../lib/road-sites.js";
import { isKvbUnit, kvbUnitLabel } from "../lib/kvb-units.js";
import { junctionNameHtml } from "./junction-name.js";
import { ROAD_FORECAST_READ } from "../api/trim.js";
import { standOf } from "../home/germany-now.js";
import { alwaysShownText, esc, foldWhole, jumpLinks, PAGE_HEAD_COPY, pageLinesHtml, pageSourcesHtml, raw, sourcesOfTexts, statusLine, topItems, type JumpLink, type StatusLamp, type TopItem } from "@viafrei/design";
import { whenOfRow } from "./motorway-first.js";
import { englishOf, germanFoldHtml, hazardWord } from "./weather-words.js";
import { sectionNameHtml } from "./junction-name.js";
import type { ApiCache } from "../api/cache.js";
import { pathFor, type Lang } from "../site/pages.js";
import { motorwayExitPath, motorwayPath } from "../site/motorways.js";
import { exitSlug } from "../site/slug.js";
import { placePath } from "../site/places.js";
import { isStationSlug, stationPath } from "../site/stations.js";
import { DWD_WARNINGS_FAMILY, atOf, instant, shownOccupancy, sourceNameOf, berlinWhen, contextOf, lacksSources, oldWarningsOf, oldWarningsReason, readBlock, sourcesFoot, speedRowsOn, staleHtml, lampOn, oldLampsOf, type BlockRead, readAt } from "./common.js";
import { creditLines, withoutNotes, withoutUnowned } from "../shared/credit-lines.js";
import { BLOCKS_COPY, closedOnce, fill, plural, pluralWith, type Plural } from "./copy.js";
import { departuresOf, departuresTable, modeChipsHtml } from "./departures.js";
import { closureIdle, entryHtml, familiesOfSituation, greenText, lampedNow, messageAnchor, messageTextHtml, rowNow, sourcesOfSituation, translatedNoteHtml, publishedHeadline, whatText, type Situation } from "./entry.js";
import { distanceText } from "./place-fuel.js";
import { CHARGING_LIST_PATH, chargingBlockHtml, chargingMapPart, ENDED_SOURCE_YIELD_M, siteOf, tallyOf, type Site } from "./charging-page.js";
import { energyPath } from "../site/energy.js";
import { chargingApiQueryOf, chargingFilterBarHtml, chargingFilterSummaryHtml, chargingNoMatchHtml, chargingSummaryHtml, chargingViewOf, isChargingFiltered, type ChargingFilter } from "./charging-filter-bar.js";
import { connectNoteLineHtml } from "../lib/connect-note.js";
import { calendarDay, TAGS, berlinDayOf } from "../lib/dates.js";
import { mapPart } from "./map-app.js";
import { placePunctualityOf, punctualityCredits, punctualityLeadHtml, type PlacePunctuality } from "./place-punctuality.js";
import { listFormat, numberFormat } from "../lib/intl-formats.js";
import { creditsFor, nearChargerFamilies, nearSourceHtml, offerHtml, placeChargerHtml, placeNearHtml } from "./motorway-layers.js";
import { ADAPTER_LICENCE } from "../site/adapter-licence.js";
import type { Attribution } from "../home/germany-now.js";
import { coachParkingFactsOf, parkingTimesText, streetParkingFactsOf } from "../lib/parking-context.js";
import { OSM_NAMED_TWIN_M, OSM_SAME_SITE_M, OSM_TWIN_M, sameParkingName } from "../lib/parking-names.js";
import { apiLangOf } from "../api/client.js";
import { OSM_STATION_FAMILY, osmDecidedSlugsOf, osmStationNoticeHtml } from "./osm-station-notice.js";
import { readStationIndex } from "./station-index.js";
import { sidGateHtml } from "../lib/sid.js";
import { departuresFold, lastPlannedOf } from "../lib/card-more.js";
import { placeMapHtml, roadMark, svgNameHtml, type PlaceMapMark } from "./place-map.js";
import { placeLorry } from "./place-lorry.js";
import { sharingHtml } from "./place-sharing.js";
import { statingFamilies } from "./road-statements.js";
import { listDates, quoteHtml } from "./context-block.js";
import { coachesHtml } from "./coach-departures.js";
import { forecastFamilies, forecastHtml } from "./parking-forecast.js";
import { stopAlertsHtml } from "./place-alerts.js";
import { ownPageOf, speedFactsHtml, speedNotesHtml } from "./speed-facts.js";
import { checkDays, checkedDirection, checkPlace, heldPast, oldListOf, readTownMore, townFold, type TownMoreAsk, townPartRows, townSizes, townSpeedRows, withTownRead } from "./speed-town.js";
import { showsOriginal } from "../i18n/original.js";
import { foreignHtml, foreignNotes, translationOf, type ForeignText } from "../shared/translation.js";
import { warningsFreshHtml } from "./motorway-card.js";
import { cityTrafficHtml } from "./city-traffic.js";
import { roadContextHtml } from "./road-context.js";
import { cardList, cardWords, failedView, lead, list, note, placeCard, watchWords, type CardContext, type CardView } from "../features/place/card.js";
import { arr, isObj, num, str } from "../shared/json.js";
import { fillHtml, nameHtml } from "../shared/html.js";
import { metresBetween } from "../shared/geo.js";
import { isSpeedNotice } from "../shared/credit-notes.js";
import { BAY_RADIUS_M, CHARGING_CARD_LIMIT, CHARGING_CARD_RADIUS_M, PLACE_LIMITS, PLACE_RINGS_M, PLACE_SHOWN, PR_FAMILIES } from "../features/place/rules.js";
import { type Point, pointAt } from "../features/place/cells.js";
import type { PlaceCardReads } from "../features/place/reads.js";
import { ageOf, footLines, footOf, isLamp, type Lamp, LAMP_WORD, lampHtml, locationMap, ring, type Row } from "../features/place/parts.js";

/** The main app's rings, metres: a card's rows are those inside the ring its nearest row falls in. */
const PLACE_RINGS = [5_000, 15_000, 50_000] as const;
/** OpenStreetMap's car parks on the parking card, at most (the main app's `OSM_PARKING_CARD_MAX`). */
export const OSM_PARKING_SHOWN = 5;
/** An OpenStreetMap car park this near a listed site is that site (the main app's `OSM_TWIN_M`). */
export { OSM_TWIN_M } from "../lib/parking-names.js";

/** The radius the API counts a city's on-street bays in (today's `ROAD_CONTEXT_RULES.street_parking.radiusM`). */
const STREET_BAYS_RADIUS_M = 300;

/**
 * The rows a card shows, as the main app's `withinRing`: those inside the ring its nearest row falls in, nearest
 * first, at most `max`; the ring with them. A row without a distance is never shown; nothing inside the last ring: null.
 */
export function withinRing<T extends Readonly<Record<string, unknown>>>(rows: readonly T[], max: number): { readonly ringM: number; readonly rows: readonly T[] } | null {
  const placed = rows.flatMap((x) => {
    const m = num(x["distanceM"]);
    return m === null ? [] : [{ x, m }];
  });
  const sorted = placed.sort((a, b) => a.m - b.m);
  const ringM = PLACE_RINGS.find((r) => (sorted[0]?.m ?? Infinity) <= r);
  return ringM === undefined ? null : { ringM, rows: sorted.filter((r) => r.m <= ringM).slice(0, max).map((r) => r.x) };
}

/** A place overview's named point, "lat,lon" to five places (the place page's cards' `at`); null without a name or a location. */
export function namedPointOf(data: unknown): { readonly name: string; readonly at: string } | null {
  const place = isObj(data) ? data["place"] : null;
  const loc = isObj(place) ? place["location"] : null;
  const name = isObj(place) && typeof place["name"] === "string" ? place["name"].trim() : "";
  if (!isObj(loc) || typeof loc["lat"] !== "number" || typeof loc["lon"] !== "number" || name === "") return null;
  return { name, at: `${loc["lat"].toFixed(5)},${loc["lon"].toFixed(5)}` };
}

const LAMP_RANK: Readonly<Record<Lamp, number>> = { green: 0, amber: 1, red: 2 };

const worse = (a: Lamp, b: Lamp): Lamp => (LAMP_RANK[b] > LAMP_RANK[a] ? b : a);

/** The speed-camera notice: the court it cites (OLG Karlsruhe) is a proper name, untranslated. */
const speedNoticeHtml = (text: string): string => esc(text).replace("OLG Karlsruhe", () => nameHtml("OLG Karlsruhe"));

// ---------------------------------------------------------------- the Ampel

type LampReason = { readonly reason: string; readonly lamp: Lamp; readonly count: number };
/** The Ampel's reason codes in the motorway pages' words; a code with none reads as a warning, never dropped. */
const WHY: Readonly<Record<string, "closure" | "ramp" | "jam" | "roadworks" | "warning">> = { road_closed: "closure", ramp_closed: "ramp", jam: "jam", narrowing: "roadworks", warning: "warning", safety: "warning", weather_warning: "warning" };

/**
 * A reason of the Ampel: its list item, and its words without markup (the first block's sentence, escaped where written);
 * `credits`: the register lines its words rest on, when they state another card's data than the roads'.
 */
type AmpelReason = { readonly html: string; readonly text: string; readonly credits?: readonly string[] };
/** `source`: the credit lines a part owes beside its reasons. */
type AmpelPart = { readonly lamp: Lamp; readonly reasons: readonly AmpelReason[]; readonly source?: string };
/**
 * The roads' part of the Ampel: their lamp with a reason per code, or a yellow reason of its own when the read failed.
 * A reason names the card it links (`ampel__reason--in-<card>`), so the topic filter's note says when its card is
 * hidden (#1085 AC 1, by the stylesheet alone).
 */
function roadsAmpel(lang: Lang, roads: BlockRead | null, now: Date): AmpelPart {
  const c = BLOCKS_COPY[lang].place;
  const mw = BLOCKS_COPY[lang].mw.ampel;
  const data = lampedNow(roads?.data, now, roads === null ? now : readAt(roads));
  const roadLamp = isObj(data) && isLamp(data["lamp"]) ? data["lamp"] : null;
  if (roads === null || roadLamp === null) return { lamp: "amber", reasons: [{ html: `<li class="ampel__reason ampel__reason--yellow">${esc(c.ampel.sightRoads)}</li>`, text: c.ampel.sightRoads }] };
  const rs = arr(isObj(data) ? data["lampReasons"] : null).filter((x): x is LampReason => isObj(x) && typeof x["reason"] === "string" && isLamp(x["lamp"]) && typeof x["count"] === "number" && x["count"] > 0);
  // old reports are a reason of their own with their Stand, and never green
  const old = oldLampsOf(roads) ? fill(mw.sight.autobahnStale, { t: berlinWhen(lang, new Date(standOf(roads.meta, "autobahn")?.at ?? roads.meta.generatedAt), now) }) : null;
  const oldReason: readonly AmpelReason[] = old === null ? [] : [{ html: `<li class="ampel__reason ampel__reason--yellow ampel__reason--in-roads"><a href="#pcard-roads">${esc(old)}</a></li>`, text: old }];
  return {
    lamp: old === null ? roadLamp : worse("amber", roadLamp),
    reasons: rs.filter((x) => old === null || x.reason !== "limited_sight").map((x): AmpelReason => {
      // a source out of sight is no warning, and its count is of sources, not of reports
      if (x.reason === "limited_sight") return { html: `<li class="ampel__reason ampel__reason--${LAMP_WORD[x.lamp]} ampel__reason--in-roads"><a href="#pcard-roads"><strong>${esc(mw.sight.word)}</strong></a></li>`, text: mw.sight.word };
      const why = mw.why[WHY[x.reason] ?? "warning"];
      const n = fill(mw.grouped, { n: x.count });
      return { html: `<li class="ampel__reason ampel__reason--${LAMP_WORD[x.lamp]} ampel__reason--in-roads"><a href="#pcard-roads"><strong>${esc(why)}</strong> · ${esc(n)}</a></li>`, text: `${why} · ${n}` };
    }).concat(oldReason),
  };
}
/**
 * The DWD's part of the Ampel: its lamp with the warnings' count, nothing when green, a yellow reason when the read
 * failed. Old warnings are a reason of their own with their Stand and keep the lamp from green; an amber lamp with no
 * warning listed names the weather source that is old, never "warning, 0".
 */
function weatherAmpel(lang: Lang, weather: BlockRead | null, now: Date): AmpelPart {
  const c = BLOCKS_COPY[lang].place;
  const mw = BLOCKS_COPY[lang].mw;
  const yellow = (text: string, linked: boolean): AmpelReason => ({ html: `<li class="ampel__reason ampel__reason--yellow${linked ? " ampel__reason--in-warnings" : ""}">${linked ? `<a href="#pcard-warnings">${esc(text)}</a>` : esc(text)}</li>`, text });
  const wxLamp = isObj(weather?.data) && isLamp(weather.data["lamp"]) ? weather.data["lamp"] : null;
  if (weather === null || wxLamp === null) return { lamp: "amber", reasons: [yellow(`${c.title.warnings}: ${c.error}`, false)] };
  const old = oldWarningsOf(weather);
  const n = arr(isObj(weather.data) ? weather.data["warnings"] : null).length;
  const reasons: AmpelReason[] = [];
  const warned = weather.meta.attribution.filter((a) => isWarningsFamily(a.family));
  if (n > 0 && wxLamp !== "green") {
    const count = n === 1 ? c.warnings.countOne : fill(c.warnings.count, { n });
    reasons.push({ html: `<li class="ampel__reason ampel__reason--${LAMP_WORD[wxLamp]} ampel__reason--in-warnings"><a href="#pcard-warnings"><strong>${esc(mw.ampel.why.warning)}</strong> · ${esc(count)}</a></li>`, text: `${mw.ampel.why.warning} · ${count}`, credits: [...new Set(warned.map(creditTextOf))] });
  }
  if (old !== null) reasons.push(yellow(oldWarningsReason(lang, old.at, now), true));
  if (reasons.length === 0 && wxLamp !== "green") {
    // the warnings are current and none is listed: another weather source keeps the lamp from green (the road forecast)
    const f = weather.meta.freshness?.find((x) => x.stale === true);
    const at = instant(f?.dataAsOf);
    const stand = at === null ? "" : ` · ${fill(mw.page.stand, { t: berlinWhen(lang, at, now) })}`;
    const source = f?.family.startsWith("dwd_road") === true ? mw.cards.kind.roadweather : mw.cards.kind.weather;
    reasons.push(yellow(f === undefined ? `${source}: ${mw.ampel.sight.word}` : `${source}: ${mw.panels.state.stale}${stand}`, false));
  }
  // the count is our summary of the DWD's warnings: its line stands with the reason, as on the motorway's Ampel;
  // a note of the answer that no source carries stands once, on the warnings card this reason links to
  const source = n > 0 && wxLamp !== "green" ? creditLines({ ...contextOf(lang, weather), meta: withoutUnowned(weather.meta) }, warned).join("") : "";
  return { lamp: old !== null ? worse("amber", wxLamp) : wxLamp, reasons, source };
}
/** The place Ampel's first reason (the order its list shows them); none when it has none. */
export const firstReason = (lang: Lang, roads: BlockRead | null, weather: BlockRead | null, now: Date): AmpelReason | undefined =>
  [...roadsAmpel(lang, roads, now).reasons, ...weatherAmpel(lang, weather, now).reasons][0];
/** The words of the place Ampel's first reason, without markup. */
export const placeAmpelReason = (lang: Lang, roads: BlockRead | null, weather: BlockRead | null, now: Date): string | undefined => firstReason(lang, roads, weather, now)?.text;
const AMPEL_KIND: Readonly<Record<Lamp, string>> = { red: "attention", amber: "info", green: "clear" };

/**
 * The inline traffic light (the digest's `ampelSvg`): three lamps in a vertical housing, the lit one filled, each with
 * its word; `p` keeps the ids unique, `line` is the id of the sentence that says why.
 */
function ampelSvg(lang: Lang, lamp: Lamp, p: string, line: string): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  const on = LAMP_WORD[lamp];
  const lamps = (["red", "yellow", "green"] as const)
    .map((l, i) => {
      const cy = 24 + i * 40;
      const is = l === on ? " is-on" : "";
      return `<circle class="ampel__lamp ampel__lamp--${l}${is}" cx="26" cy="${String(cy)}" r="15"/><text class="ampel__label${is}" x="52" y="${String(cy + 5)}">${esc(c.lamp[l])}</text>`;
    })
    .join("");
  return `<svg class="ampel__svg" viewBox="0 0 150 128" role="img" aria-labelledby="${p}-t" aria-describedby="${line}" focusable="false"><title id="${p}-t">${esc(fill(c.svgTitle, { lamp: c.lamp[on] }))}</title><rect class="ampel__housing" x="4" y="2" width="44" height="124" rx="10"/>${lamps}</svg>`;
}

/**
 * The place's Ampel (the main app's `placeAmpel`, one rule): the worse of the roads' lamp and the DWD's lamp at the
 * point; a read that failed is a yellow reason of its own, so green needs both answers.
 */
export function placeAmpelHtml(lang: Lang, label: string, roads: BlockRead | null, weather: BlockRead | null, now: Date, point: { readonly lat: number; readonly lon: number } | null = null, marks: readonly PlaceMapMark[] = []): string {
  const c = BLOCKS_COPY[lang].place;
  const mw = BLOCKS_COPY[lang].mw.ampel;
  const r = roadsAmpel(lang, roads, now);
  const x = weatherAmpel(lang, weather, now);
  const reasons = [...r.reasons, ...x.reasons];
  const lamp = worse(worse("green", r.lamp), x.lamp);
  const w = LAMP_WORD[lamp];
  const shown = [roads, weather].filter((x): x is BlockRead => x !== null);
  const at = shown.length === 0 ? now : new Date(Math.min(...shown.map((x) => atOf(x).getTime())));
  const line =
    reasons.length === 0
      ? `<strong class="ampel__word">${esc(mw.lamp[w])}</strong> — ${esc(fill(greenText(lang, isObj(roads?.data) ? roads.data["situations"] : null, now), { t: berlinWhen(lang, at, now) }))}`
      : `<strong class="ampel__word">${esc(mw.lamp[w])}</strong>`;
  const head = esc(fill(c.ampel.head, { place: "\u0000" })).replace("\u0000", () => nameHtml(label));
  const scope = esc(fill(c.ampel.scope, { km: ring(lang, PLACE_RINGS_M.roads), place: "\u0000" })).replace("\u0000", () => nameHtml(label));
  const why = reasons.length === 0 ? "" : `<ol class="ampel__why" id="pampel-why" aria-label="${esc(mw.reasonsLabel)}">${reasons.map((x) => x.html).join("")}</ol>`;
  return `<div role="region" class="pcard pcard--${AMPEL_KIND[lamp]} ampel ampel--${w} place-ampel" id="place-ampel" aria-labelledby="pampel-h"><header class="pcard__head"><h3 class="pcard__title ampel__title" id="pampel-h">${head}</h3></header><div class="ampel__body">${ampelSvg(lang, lamp, "pampel", "pampel-line")}<div class="ampel__text"><p class="ampel__line" id="pampel-line">${line}</p><p class="motorway__note ampel__scope">${scope}</p>${why}${x.source ?? ""}</div></div>${placeMapFold(lang, placeMapHtml(lang, point, PLACE_RINGS_M.roads, marks, roads === null ? null : new Date(standOf(roads.meta)?.at ?? roads.meta.generatedAt), now))}</div>`;
}

/**
 * The digest-era place Ampel's map fold (`renderPlaceAmpel`, #1176/#1177; v0.11.7's API renderer drew no place map, so
 * this is kept as an extra that asks no read and only lowers the page): the map folded WHOLE behind its own "Karte anzeigen" line
 * (data-steward ruling FS-2026-11-06: its credit lines inside with it, FS1; the summary naming every publisher, FS3; a line
 * of a class the ruling did not read lifted out right after the fold, FS8). From 601 px the stylesheet opens it, but the
 * desktop home and a station's desktop keep it closed (`site.css`, `ampel__mapfold`): the lamp, its reasons and its line
 * are the first screen. "" stays "".
 */
function placeMapFold(lang: Lang, map: string): string {
  return map === "" ? "" : foldWhole(lang, map, esc(fill(PAGE_HEAD_COPY[lang].showCounted, { x: PAGE_HEAD_COPY[lang].map })), "ampel__mapfold");
}

// ---------------------------------------------------------------- the first block

/** The first block's frame, which the layout lifts under the H1 (`liftPlaceFirst`); not imported from `lib/commute`, whose motorway page imports these cards. */
const PAGE_FIRST_OPEN = '<div class="pagefirst" id="page-first">';
const PAGE_FIRST_CLOSE = "</div><!--/page-first-->";
const FIRST_CARD = { closure: "closures", jam: "jams", accident: "jams", roadworks: "roadworks" } as const;
const FIRST_SEVERITY = { closures: "closure", jams: "jam", warnings: "disruption", roadworks: "roadworks" } as const;
const FIRST_LAMP: Readonly<Record<string, StatusLamp>> = { red: "red", yellow: "amber", green: "green" };

/**
 * How many rows a card lists (the `<li>` of its list, those behind its "alle N anzeigen" too, as 0.11.7's `countOf`
 * counted the card's items), null when it lists none: a jump chip's number (FS4).
 */
export function rowsCountOf(html: string): number | null {
  // the list's rows past its first ones stand behind its "alle N anzeigen" fold (`list`): they count too
  const m = /<ul class="pcard__list">([\s\S]*?)<\/ul>(?:<details class="pcard__more pcard__rest"><summary class="pcard__moresum"[^>]*>(?:(?!<\/summary>)[\s\S])*<\/summary><div class="pcard__morebody"><ul [^>]*class="pcard__list"[^>]*>([\s\S]*?)<\/ul>)?/u.exec(html);
  return m === null ? null : (`${m[1] ?? ""}${m[2] ?? ""}`.match(/<li\b/gu) ?? []).length;
}

/** A card the first block links to; `count` null: its chip has no number. */
export type CardJump = { readonly id: string; readonly title: string; readonly count: number | null };

/**
 * #1176 (prod 0.11.7's `placeFirstHtml`): a place page's first block (a point's cards — a station's, an exit's — have their
 * page's own), lifted under the H1 — the Ampel's lamp with the road
 * rows counted (or the Ampel's reason when no row is), the first rows, the sources they come from and the jump chips to
 * the cards shown. Built from the reads the cards already hold; a block resting on an `ALWAYS_SHOWN` source keeps its
 * register line beside it and stands in a `data-nosnippet` box (FS11d), so the head reads no "now" from it.
 * `credits`: the register lines of the warnings card that `reason` rests on, shown when it is the sentence.
 */
export function placeFirstHtml(lang: Lang, ampel: string, reason: string | undefined, roads: BlockRead | null, cards: readonly CardJump[], now: Date, at: Point | null = null, credits: readonly string[] = []): string {
  const h = PAGE_HEAD_COPY[lang];
  const w = BLOCKS_COPY[lang].counts;
  const read = roads !== null && isObj(roads.data) && Array.isArray(roads.data["situations"]);
  const rows = read ? (roads.data as { situations: unknown[] }).situations.filter(isObj).slice(0, PLACE_LIMITS.roads) as unknown as readonly Situation[] : [];
  const lamp: StatusLamp = read ? (FIRST_LAMP[/\bampel--(red|yellow|green)\b/u.exec(ampel)?.[1] ?? ""] ?? "unknown") : "unknown";
  const cardOf = (s: Situation): keyof typeof FIRST_SEVERITY => (FIRST_CARD as Readonly<Record<string, keyof typeof FIRST_SEVERITY>>)[s.kind] ?? "warnings";
  // a closure still to come, or over, is listed, not counted; a green lamp over it says that nothing in force is reported
  const n = (k: keyof typeof FIRST_SEVERITY): number => rows.filter((s) => cardOf(s) === k && (k !== "closures" || rowNow(s, now) === "in_force")).length;
  const nothing = roads !== null && rows.some((s) => closureIdle(s, now)) ? fill(greenText(lang, rows, now), { t: berlinWhen(lang, atOf(roads), now) }) : h.nothing;
  const counted = [plural(lang, w.closures, n("closures")), plural(lang, w.jams, n("jams")), plural(lang, w.warnings, n("warnings")), plural(lang, w.roadworks, n("roadworks"))].filter((_, i) => [n("closures"), n("jams"), n("warnings"), n("roadworks")][i]! > 0);
  // no road row and not green: the Ampel's first reason is the sentence ("nothing reported" would contradict the lamp)
  const byReason = read && counted.length === 0 && lamp !== "green" && reason !== undefined;
  const sentence = !read ? esc(h.error) : counted.length > 0 ? esc(counted.join(", ")) : byReason ? esc(reason) : esc(lacksSources(roads) ? BLOCKS_COPY[lang].gap.note : nothing);
  const stand = read ? esc(fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, atOf(roads), now) })) : null;
  // each item links to its row where a card lists it (the roads card's listed rows, the motorways card's Autobahn rows),
  // else to the card that holds it: an anchor no listed row carries is never linked
  const anchors = roadAnchorsOf(rows);
  const split = roadRowsOf(roads, at);
  const shown = new Set([...(split?.listed ?? []), ...(split?.motorways ?? [])].map((x) => x.anchor));
  const items: TopItem[] = rows.map((s, i) => {
    const id = shown.has(anchors[i]!) ? anchors[i]! : isAutobahnCardRow(s) ? "pcard-motorways" : "pcard-roads";
    const card = cardOf(s);
    const section = [s.position?.junctionFrom, s.position?.junctionTo].filter((v): v is string => v !== null && v !== undefined && v.trim() !== "").join(" - ");
    const where = [s.road ? `<span translate="no">${esc(s.road)}</span>` : "", section === "" ? "" : sectionNameHtml(lang, section)].filter((x) => x !== "").join(" ");
    return { severity: FIRST_SEVERITY[card], what: raw(esc(h.what[FIRST_SEVERITY[card]])), where: raw(`<a class="mw-in" href="#${esc(id)}">${where === "" ? esc(whatText(lang, s)) : where}</a>`), when: whenOfRow(lang, card, s, now) };
  });
  const texts = rows.length > 0 || (read && lamp === "green") ? (roads?.meta.attribution ?? []).filter((a) => rows.length === 0 || rows.some((s) => familiesOfSituation(s).includes(a.family))).map(creditTextOf) : [];
  const warned = byReason ? credits : [];
  const lines = [...texts, ...warned].filter(alwaysShownText);
  const links: JumpLink[] = cards.map((x) => ({ target: `pcard-${x.id}`, label: raw(esc(x.title)), count: x.count }));
  const now0 = String(statusLine({ lamp, lampWord: raw(esc(h.lamp[lamp])), sentence: raw(sentence), stand: stand === null ? null : raw(stand), id: "place-status" })) + String(topItems(items, raw(esc(h.top)))) + pageLinesHtml(lines);
  return PAGE_FIRST_OPEN + (lines.length > 0 ? `<div class="pagefirst__now" data-nosnippet>${now0}</div>` : now0) + pageSourcesHtml(lang, [...sourcesOfTexts(texts, "#pcard-roads-sources"), ...sourcesOfTexts(warned, "#pcard-warnings-sources")]) + String(jumpLinks(links, raw(esc(h.jumps)))) + PAGE_FIRST_CLOSE;
}

// ---------------------------------------------------------------- the cards

/** The road-forecast rows the weather card lists for its nearest station (today's `ROAD_WEATHER_HOURS`). */
export const ROAD_WEATHER_HOURS = 6;
/** A road class from this one on is slippery (today's `SLIPPERY_FROM`: snow, hoar frost, freezing wet, black ice). */
const SLIPPERY_FROM = 3;
const HOUR_MS = 3_600_000;

type ForecastHour = { readonly at: Date; readonly runAt: Date | null; readonly rc: number | null; readonly ts: number | null; readonly air: number | null };

/** A station's hours from the current slot on (never a slot that is over), oldest first. */
function hoursOf(s: Readonly<Record<string, unknown>>, now: Date): ForecastHour[] {
  const from = Math.floor(now.getTime() / 60_000) * 60_000;
  return arr(s["hours"])
    .filter(isObj)
    .flatMap((h) => {
      const at = instant(h["validAt"]);
      return at === null || at.getTime() < from ? [] : [{ at, runAt: instant(h["runAt"]), rc: num(h["roadCondition"]), ts: num(h["surfaceTempC"]), air: num(h["airTempC"]) }];
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * The DWD road-surface forecast as a block of the weather card, as today's page shows it on every place page, a
 * warning in force or none: a head that says model forecast with the run time (the stale caution first when the run is
 * older than four hours), the nearest station's next hours, the stations with their first slippery hour when one
 * forecasts one, else the one "none until" sentence, and the point-not-road sentence. Nothing when no station has an
 * hour to come or the run is older than a day.
 */
function roadForecastHtml(lang: Lang, d: Readonly<Record<string, unknown>>, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.roadWeather;
  const stations = arr(d["roadForecast"]).filter(isObj).slice(0, ROAD_FORECAST_READ).map((s) => ({ s, hours: hoursOf(s, now) }));
  const nearest = stations[0];
  const first = nearest?.hours[0];
  if (nearest === undefined || first === undefined) return "";
  const runAt = first.runAt ?? first.at;
  if (now.getTime() - runAt.getTime() > 24 * HOUR_MS) return "";
  const until = new Date(now.getTime() + 24 * HOUR_MS);
  const deg = (v: number): string => numberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.round(v * 10) / 10).replace(/^-/, "−");
  const cls = (rc: number | null): string => (rc === null ? c.clsNone : (c.cls[rc] ?? c.clsNone));
  const temp = (ts: number | null): string => (ts === null ? c.tempNone : fill(c.temp, { v: deg(ts) }));
  const rows = nearest.hours.slice(0, ROAD_WEATHER_HOURS).map((h) => {
    const parts = [...(h.air === null ? [] : [fill(c.air, { v: deg(h.air) })]), `${temp(h.ts)}, ${cls(h.rc)}`];
    return `<li><span class="num">${esc(berlinWhen(lang, h.at, now))}</span> ${esc(parts.join(" · "))}</li>`;
  });
  const slips = stations.map(({ s, hours }) => ({ s, slip: hours.find((h) => h.at <= until && h.rc !== null && h.rc >= SLIPPERY_FROM) }));
  const slippery = slips.some((x) => x.slip !== undefined);
  const none = fill(c.noSlip, { t: berlinWhen(lang, until, now) });
  const lines = slips.map(({ s, slip }) => {
    const m = num(s["distanceM"]);
    const seg = s["segmentType"] === 2 ? c.segment.bridge : c.segment.road;
    const when = slip === undefined ? esc(none) : `<strong>${esc(fill(c.slip, { t: berlinWhen(lang, slip.at, now), cls: cls(slip.rc), temp: temp(slip.ts) }))}</strong>`;
    return `<li>${nameHtml(str(s["name"]) ?? "")} (${esc(seg)}${m === null ? "" : `, ${esc(distanceText(lang, m))}`}) · ${when}</li>`;
  });
  const notes = [slippery ? c.slipNote : `${none.charAt(0).toUpperCase()}${none.slice(1)}.`, c.point].map((n) => note(n)).join("");
  const stale = now.getTime() - runAt.getTime() > 4 * HOUR_MS ? `${esc(c.stale)} ` : "";
  return `<div><p class="pcard__subhead">${stale}${esc(fill(c.head, { t: berlinWhen(lang, runAt, now) }))}</p><p class="pcard__note">${esc(fill(c.hoursHead, { station: "\u0000" })).replace("\u0000", () => junctionNameHtml(lang, str(nearest.s["name"]) ?? ""))}</p>${pagedRows(lang, rows, '<ul class="pcard__deps">', PAGE_ROWS, "pcard-warnings-hours-rest")}${slippery ? list(lines, "slippery") : ""}${notes}</div>`;
}

/**
 * A warning's headline in the page's language: the DWD's German one on the German page, its own English one on the
 * English page (only as the DWD issued it, `unaltered`), with the row its source is credited by; elsewhere what it warns
 * of in the page's words (`own` false); null when the answer does not say.
 */
function warningHeadline(lang: Lang, w: Row): { readonly text: string; readonly own: boolean; readonly from: readonly Row[] } | null {
  const en = lang === "en" ? englishOf(w) : null;
  const text = showsOriginal(lang) ? str(w["headline"]) : (en?.headline ?? hazardWord(lang, w["hazard"], w["event"] ?? w["headline"]));
  return text === null ? null : { text, own: showsOriginal(lang) || en !== null, from: en === null ? [] : [en.row] };
}

/**
 * The sources of the road forecast shown: those its stations name; while the API names none, the DWD's forecast when the
 * answer credits it, else every weather line of the answer but the warnings' own.
 */
const FIRST_ROAD_FORECAST = "dwd_road_forecast";
function forecastSources(r: BlockRead): readonly Row[] {
  const d = isObj(r.data) ? r.data : {};
  const named = arr(d["roadForecast"]).filter(isObj).filter((x) => typeof x["sourceFamily"] === "string");
  if (named.length > 0) return named;
  const all = r.meta.attribution.filter((a) => a.domain === "weather").map((a) => a.family);
  if (all.includes(FIRST_ROAD_FORECAST)) return [{ sourceFamily: FIRST_ROAD_FORECAST }];
  const warned = new Set(arr(d["warnings"]).filter(isObj).map((w) => w["sourceFamily"]));
  return all.filter((f) => f !== DWD_WARNINGS_FAMILY && !warned.has(f)).map((f) => ({ sourceFamily: f }));
}

/** The DWD warnings in force at the point; none is the card's clear line, never an all-clear without the answer. */
function warningsCard(lang: Lang, r: BlockRead | null, now: Date, fold = false): CardView | null {
  const c = BLOCKS_COPY[lang].place;
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["warnings"])) return failedView(lang);
  const rows = r.data["warnings"].filter(isObj);
  // today's page: the road forecast stands in the card on every day, a warning in force or none
  const road = roadForecastHtml(lang, r.data, now);
  // none in force and no forecast: no card; the set's quiet block at its end says so (`quietHtml`)
  const old = oldWarningsOf(r);
  if (rows.length === 0 && road === "" && old === null) return null;
  const items = rows.map((w) => {
    const level = num(w["level"]);
    const word = level !== null && String(level) in c.warnings.level ? c.warnings.level[String(level) as keyof typeof c.warnings.level] : "";
    const v = isObj(w["validity"]) ? w["validity"] : {};
    const until = instant(v["until"]);
    const when = until === null ? c.warnings.open : fill(c.warnings.until, { t: berlinWhen(lang, until, now) });
    const headline = warningHeadline(lang, w);
    // no text of the DWD's in the page's language: its German one stays within reach
    const german = showsOriginal(lang) || headline?.own === true ? "" : germanFoldHtml(lang, [str(w["headline"]), str(w["description"])]);
    return `<li>${headline === null ? "" : `<strong>${headline.own ? nameHtml(headline.text) : esc(headline.text)}</strong> · `}${esc(word)} · ${esc(when)}${german}</li>`;
  });
  const count = rows.length === 1 ? c.warnings.countOne : fill(c.warnings.count, { n: rows.length });
  // the forecast's line is credited beside the warnings' when it is shown (its station catalogue carries the same words, said once)
  const german = road === "" ? rows : [...(rows.length === 0 && old === null ? [] : [{ sourceFamily: DWD_WARNINGS_FAMILY }]), ...forecastSources(r)];
  const credited = [...german, ...rows.flatMap((w) => warningHeadline(lang, w)?.from ?? [])];
  return { state: "rows", body: (rows.length === 0 ? lead(old === null ? c.warnings.clear : BLOCKS_COPY[lang].state.weatherStale) : lead(count) + cardList(items, fold)) + road + staleHtml(lang, r, now), credits: footOf(lang, r, credited), attention: true };
}

const STOP_MODES = ["rail", "sbahn", "subway", "tram", "bus"] as const;
type StopMode = (typeof STOP_MODES)[number];
const MODE_ICON: Readonly<Record<"rail" | "tram" | "bus", string>> = { rail: "🚆", tram: "🚊", bus: "🚌" };
/** A mode as a badge: S and U are the signs themselves, read out by their full name; the others a pictogram, read out likewise. */
function modeBadge(lang: Lang, m: StopMode): string {
  const word = esc(BLOCKS_COPY[lang].place.stations.mode[m]);
  if (m === "sbahn" || m === "subway") {
    const letter = m === "sbahn" ? "S" : "U";
    return `<span class="pcard__mode pcard__mode--${letter.toLowerCase()}"><span aria-hidden="true" translate="no">${letter}</span><span class="visually-hidden">${word}</span></span>`;
  }
  return `<span class="pcard__mode pcard__mode--${m}"><span aria-hidden="true">${MODE_ICON[m]}</span><span class="visually-hidden">${word}</span></span>`;
}

/** The minutes the answer's window spans (the boards' "next N minutes"); the API's default hour when it names none. */
function windowMinutes(data: Record<string, unknown>): number {
  const w = isObj(data["window"]) ? data["window"] : {};
  const from = Date.parse(str(w["from"]) ?? "");
  const until = Date.parse(str(w["until"]) ?? "");
  return Number.isNaN(from) || Number.isNaN(until) || until <= from ? 60 : Math.round((until - from) / 60_000);
}

/** The city survey publishers, named on the card as their own credit lines name them (prod 0.11.7's `SURVEY_PUBLISHER`, #586, #612). */
const SURVEY_PUBLISHER: Readonly<Record<string, string>> = { dresden_bf_haltestellen: "Landeshauptstadt Dresden", muenster_bf_haltestellen: "Stadtwerke Münster", vbb_haltestellenzugaenge: "VBB" };
/** The national survey's two lists, labelled as the BFRK's and with their checked state. */
const NATIONAL_SURVEYS: ReadonlySet<string> = new Set(["bfrk_spnv", "bfrk_oepnv"]);

/**
 * What a step-free survey counted at a stop (`listStopBoards` include=survey, `stops[].survey`), as prod 0.11.7's
 * stations card said it: a survey, never a working lift — "Erhebung VBB: 3 Aufzüge" behind the stop's one closed
 * "Ausstattung" disclosure under its departures. A city publisher states no data status, so it is named, never called
 * checked. Nothing when the answer carries no survey (a stop no survey lists).
 */
export function stopSurveyHtml(lang: Lang, survey: unknown, facilities: unknown = null, attribution: readonly Attribution[] = []): string {
  const s = BLOCKS_COPY[lang].place.stations;
  const units = facilityUnitsOf(facilities);
  const surveyLine = stopSurveyLine(lang, survey, attribution);
  if (surveyLine === "" && units.length === 0) return "";
  // #1147: a unit out of service is said in the summary, per kind, without opening anything; named in the facts line
  const kinds = [...new Set(units.map((u) => u.kind))];
  const words = s.facility as Readonly<Record<string, string>>;
  const down = kinds.flatMap((k) => {
    const n = units.filter((u) => u.kind === k && u.state === "inactive").length;
    return n === 0 ? [] : [`${words[k] ?? words["other"] ?? k}: ${String(n)} ${s.outOfService}`];
  });
  const out = units.filter((u) => u.state === "inactive").map((u) => u.name);
  const parts = [surveyLine, out.length === 0 ? "" : `<strong>${esc(s.outOfService)}:</strong> ${out.map((x) => esc(x)).join(", ")}`].filter((x) => x !== "");
  const summary = `${esc(s.facilities)}${down.length === 0 ? "" : ` · <strong>${esc(down.join(", "))}</strong>`}`;
  return `<details class="pcard__more"><summary class="pcard__moresum">${summary}</summary><div class="pcard__morebody"><span class="pcard__sub pcard__fac">${parts.join(" · ")}</span></div></details>`;
}

type FacilityUnit = { readonly kind: string; readonly state: string; readonly name: string; readonly family: string | null };
/**
 * A stop's lifts and escalators (`listStopBoards` include=facilities, `stops[].facilities`, as `listStationFacilities`
 * answers them), each named as the station page names it: its position, a KVB unit by its Kennung, else its number.
 */
function facilityUnitsOf(facilities: unknown): readonly FacilityUnit[] {
  if (!isObj(facilities) || !Array.isArray(facilities["facilities"])) return [];
  return facilities["facilities"].filter(isObj).map((u) => {
    const family = str(u["sourceFamily"]);
    const kvb = isKvbUnit(family);
    const name = (kvb ? kvbUnitLabel(str(u["id"]) ?? "", str(u["position"])) : (str(u["position"]) ?? str(u["equipmentNo"]))) ?? str(u["id"]) ?? "";
    return { kind: str(u["kind"]) ?? "other", state: str(u["state"]) ?? "unknown", name, family };
  });
}
/** The families of a stop's units, for its credit. */
const facilityFamiliesOf = (facilities: unknown): readonly string[] => facilityUnitsOf(facilities).flatMap((u) => (u.family === null ? [] : [u.family]));

/** The survey's line ("Erhebung VBB: 3 Aufzüge"), escaped; "" when the answer carries no survey that counted something. */
function stopSurveyLine(lang: Lang, survey: unknown, attribution: readonly Attribution[]): string {
  if (!isObj(survey) || typeof survey["source"] !== "string") return "";
  const s = BLOCKS_COPY[lang].place.stations;
  const v = s.survey;
  const count = (word: Plural, n: number | null): string | null => (n === null || n <= 0 ? null : pluralWith(lang, word, n, { n }));
  const b = isObj(survey["boarding"]) ? survey["boarding"] : null;
  const counted = [
    survey["stepFree"] === "yes" ? v.stepFreeYes : survey["stepFree"] === "partial" ? v.stepFreePartial : null,
    count(v.boardingLevel, b === null ? null : num(b["level"])),
    count(v.boardingLimited, b === null ? null : num(b["limited"])),
    count(v.boardingNone, b === null ? null : num(b["none"])),
    count(v.lifts, num(survey["lifts"])),
    count(v.ramps, num(survey["ramps"])),
    count(v.guidance, num(survey["guidance"])),
  ].filter((t): t is string => t !== null);
  if (counted.length === 0) return "";
  // a survey the site has no words of its own for is named by its credit line; the two national ones are the BFRK's
  const source = survey["source"];
  const line = NATIONAL_SURVEYS.has(source) ? undefined : attribution.find((a) => a.family === source);
  const by = SURVEY_PUBLISHER[source] ?? (line === undefined ? undefined : sourceNameOf(line));
  const label = by !== undefined ? fill(v.labelBy, { by }) : survey["validated"] === true ? v.labelChecked : v.label;
  return esc(`${label}: ${counted.join(", ")}`);
}

/**
 * The nearest stops and what leaves there (`listStopBoards`, the main app's transit card): each stop with its modes (the
 * modes its listed departures carry), its walk, and its departures as the station page's board writes them; the mode
 * chips over them when more than one mode leaves. A stop the API names a station page for (its `slug`) links
 * it. The credits are the families of the departures shown: the timetable's and each live feed that spoke for one.
 *
 * 0.11.7's region lead stands over the stops (`placePunctualityOf`): the share of late trips in the city, Kreis or
 * Land, the window and the skipped stops, credited by its own answer; the card asks for attention (its pill) when that
 * share does or a shown departure is cancelled. Each stop's line ends with its map links (" · Karte · Google Maps").
 */
function stationsCard(lang: Lang, r: BlockRead | null, coaches: BlockRead | null | undefined, now: Date, catalogue: BlockRead | null | undefined, ownStation: string | null = null, punct: PlacePunctuality = { kind: "none" }, fold = false, page: string | null = null): CardView {
  const c = BLOCKS_COPY[lang].place;
  const s = c.stations;
  const pLead = punctualityLeadHtml(lang, punct);
  // a stated or withheld lead stands first; a failed one is a note after the stops (0.11.7's `stationsPiece`)
  const [before, after] = punct.kind === "figure" ? [pLead, ""] : ["", pLead];
  const pAttention = punct.kind === "figure" && punct.attention;
  const pFoot = (credited: ReadonlySet<string>): string => punctualityCredits(lang, punct, credited);
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["stops"])) return failedView(lang, s.error, coachesHtml(lang, coaches, [], now));
  const stops = r.data["stops"].filter(isObj).filter((x) => (num(x["distanceM"]) ?? Infinity) <= PLACE_RINGS_M.stops);
  const d = ring(lang, PLACE_RINGS_M.stops);
  // #711: the shared bikes, a block of their own under the card's sources (0.11.7's `after`), whether or not a stop is near
  const bikes = sharingHtml(lang, r, now);
  // #308: the coaches and private trains, after the local stops; a train a stop lists too stands once, at its stop
  const apart = coachesHtml(lang, coaches, stops.flatMap((x) => arr(x["departures"]).filter(isObj)), now);
  if (stops.length === 0) return { state: "none", body: before + lead(fill(s.none, { d })) + after + staleHtml(lang, r, now) + apart, credits: sourcesFoot(lang, footLines(lang, r) + pFoot(new Set(r.meta.attribution.map((a) => a.family)))), attention: pAttention, after: bikes };
  const shown = stops.map((st) => ({ st, deps: departuresOf(st["departures"]), raw: arr(st["departures"]).filter(isObj) }));
  // a stop's station page is linked only against the held catalogue — a page the OpenStreetMap match alone
  // decided brings the match's ODbL notice into the card's foot, once (the digest's place-tiles `card()`); with no
  // catalogue, or a decided page whose match the catalogue does not credit, the stop is named, not linked
  const decided = catalogue === null || catalogue === undefined ? null : osmDecidedSlugsOf(catalogue.data);
  const credit = catalogue?.meta.attribution.find((a) => a.family === OSM_STATION_FAMILY) ?? null;
  const links = (slug: string | null): slug is string => slug !== null && isStationSlug(slug) && decided !== null && (credit !== null || !decided.has(slug));
  const items = shown.map(({ st, deps, raw }, k) => {
    const name = str(st["name"]) ?? "";
    const slug = str(st["slug"]);
    // #1084: on a station's page its own stop is the current page, named "dieser Bahnhof" (the digest's `hereHead`)
    const own = slug !== null && slug === ownStation && isStationSlug(slug);
    const head = own
      ? `<a href="${esc(stationPath(lang, slug))}" aria-current="page">${nameHtml(name)}</a> <span class="pcard__here">${esc(s.here)}</span>`
      : links(slug)
        ? `<a href="${esc(stationPath(lang, slug))}">${nameHtml(name)}</a>`
        : nameHtml(name);
    const modes = STOP_MODES.filter((m) => raw.some((x) => x["mode"] === m));
    const dist = num(st["distanceM"]);
    const walk = dist === null ? "" : esc(`${distanceText(lang, dist)} · ${fill(s.walk, { w: Math.max(1, Math.ceil(dist / 80)) })}`);
    // row #14 (#938 E1): the stop's next departures behind a fold, read from the last one shown
    const loc = isObj(st["location"]) ? st["location"] : {};
    const lat = num(loc["lat"]);
    const lon = num(loc["lon"]);
    // 0.11.7's stop line ends with its map links, as #181's message rows do (`mapPart`: nothing for a stop without a point)
    const sub = `<span class="pcard__sub">${modes.map((m) => modeBadge(lang, m)).join(" ")}${modes.length === 0 || walk === "" ? "" : " "}${walk}${mapPart(lang, lat, lon)}</span>`;
    const stopId = str(st["stopId"]);
    const last = lastPlannedOf(raw);
    const fold = deps.length === 0 || lat === null || lon === null || stopId === null || last === null ? "" : departuresFold(lang, `${lat.toFixed(6)},${lon.toFixed(6)}`, stopId, last, 1);
    return `<li><span id="stations-r${String(k)}" class="pcard__stop">${head}</span>${sub}${deps.length === 0 ? "" : departuresTable(lang, deps, now) + fold}${stopSurveyHtml(lang, st["survey"], st["facilities"], r.meta.attribution)}</li>`;
  });
  // a survey said on a stop is credited beside the departures (its family is the survey's `source`)
  const surveyed = shown.flatMap(({ st }) => [...(isObj(st["survey"]) && stopSurveyLine(lang, st["survey"], r.meta.attribution) !== "" ? [st["survey"]["source"]] : []), ...facilityFamiliesOf(st["facilities"])]);
  // 0.11.7's alerts under the stops: the first in a line, "Alle Meldungen (N)" in a fold, each shown one credited
  const german = page !== null ? placePath("de", page) : ownStation !== null ? stationPath("de", ownStation) : null;
  const alerts = stopAlertsHtml(lang, r, now, german === null ? null : `${german}#pcard-stations`);
  const families = [...shown.flatMap(({ raw }) => raw.flatMap((x) => [x["sourceFamily"], x["realtimeSource"]])), ...surveyed, ...alerts.families].map((f) => ({ sourceFamily: f }));
  const body = before + lead(fill(s.lead, { d, m: windowMinutes(r.data) })) + modeChipsHtml(lang, "stations", shown.flatMap((x) => x.deps)) + cardList(items, fold) + alerts.html + after + staleHtml(lang, r, now) + apart;
  const linksDecided = credit !== null && shown.some(({ st }) => { const s = str(st["slug"]); return links(s) && decided?.has(s) === true; });
  const credited = new Set(families.map((f) => f.sourceFamily).filter((f): f is string => typeof f === "string"));
  const cancelled = shown.some(({ deps }) => deps.some((x) => x.cancelled));
  return { state: "rows", body: body, credits: sourcesFoot(lang, footLines(lang, r, families) + pFoot(credited)) + (linksDecided ? osmStationNoticeHtml(lang, r.meta, credit) : ""), attention: pAttention || cancelled, after: bikes };
}

/**
 * The held station catalogue the stations card links its stops' pages against (`stationsCard`): read only when a stop
 * of `stops` names a station page; undefined when none does, null when it could not be read (the stops are then named,
 * not linked, so the cards never wait on or fail for it).
 */
export async function stationLinksOf(cache: ApiCache, stops: BlockRead | null, timeoutMs?: number): Promise<BlockRead | null | undefined> {
  const named = stops !== null && isObj(stops.data) && arr(stops.data["stops"]).some((x) => isObj(x) && isStationSlug(str(x["slug"]) ?? ""));
  return named ? readStationIndex(cache, timeoutMs) : undefined;
}

type ParkingKind = keyof (typeof BLOCKS_COPY)["de"]["place"]["parking"]["kind"];
const PARKING_KIND: Readonly<Record<string, ParkingKind>> = { garage: "car_park", car_park: "car_park", surface: "car_park", park_and_ride: "park_and_ride", truck: "truck", truck_parking: "truck", rest_area: "rest_area" };

type ParkingCopy = (typeof BLOCKS_COPY)[Lang]["place"]["parking"];
/** A site's occupancy words: full, closed, or the free spaces with the share taken; "" where the operator states none. */
function parkingState(p: ParkingCopy, occ: Readonly<Record<string, unknown>> | null, free: number | null, total: number | null): string {
  if (occ === null) return "";
  if (occ["state"] === "full") return p.full;
  if (occ["state"] === "closed") return p.closed;
  if (free === null) return "";
  return [fill(p.free, { n: free }), total === null || total === 0 ? "" : fill(p.pct, { p: Math.round(((total - free) / total) * 100) })].filter((t) => t !== "").join(", ");
}
/**
 * Whether a reading is one of the contract that states the percentage (viafrei-api #111 A1 as amended 2026-12-22):
 * its `percent` is there, a number or null. An API that does not send the field yet is written as before.
 */
export const statesPercent = (occ: Readonly<Record<string, unknown>> | null): occ is Readonly<Record<string, unknown>> => occ !== null && Object.hasOwn(occ, "percent");

/**
 * A lorry park's report as its source publishes it (A1): the status in a word and the percentage. No free-space
 * figure: the source publishes none and none is derived. A status it does not name and a percentage it does not
 * state say nothing, never a zero.
 */
/** A published percentage in the page language's own number and percent form ("85 %", "85%", "%85"; a decimal with its own mark). */
export const percentText = (lang: Lang, pct: number): string => numberFormat(TAGS[lang], { style: "percent", maximumFractionDigits: 1 }).format(pct / 100);
function reportWords(lang: Lang, p: ParkingCopy, occ: Readonly<Record<string, unknown>>): string {
  const word = { free: p.stFree, filling: p.stFilling, full: p.full, closed: p.closed }[str(occ["state"]) ?? ""] ?? "";
  const pct = num(occ["percent"]);
  return [word, pct === null || pct < 0 ? "" : fill(p.pctShare, { p: percentText(lang, pct) })].filter((t) => t !== "").join(", ");
}

/**
 * A lorry park's row after the terms were accepted (`lib/sid.ts`, the one writer of a Toll Collect figure): its kind,
 * name, the STATIC capacity of the site (`capacityTruck`, labelled as a fixed figure, never a live count), the report's
 * status and percentage, the distance. A reading of the earlier contract is written by `parkingRow`, as before.
 */
export function lorryReportRow(lang: Lang, x: Readonly<Record<string, unknown>>): string {
  const occ = shownOccupancy(x);
  // a reading of the earlier contract, and one whose source does publish a free count, are written as before
  if (!statesPercent(occ) || num(occ["free"]) !== null) return parkingRow(lang, "lorry", x);
  const p = BLOCKS_COPY[lang].place.parking;
  const kind = p.kind[PARKING_KIND[str(x["kind"]) ?? ""] ?? "other"];
  const name = str(x["name"]);
  const dist = num(x["distanceM"]);
  const cap = num(x["capacityTruck"]);
  const state = reportWords(lang, p, occ);
  const parts = [esc(kind), name === null ? "" : nameHtml(name), cap === null || cap <= 0 ? "" : esc(fill(p.capStatic, { n: numberFormat(lang).format(cap) })), state === "" ? "" : `<span class="pcard__state">${esc(state)}</span>`, dist === null ? "" : esc(distanceText(lang, dist))].filter((t) => t !== "");
  return `<li>${parts.join(" · ")}${locationMap(lang, x["location"])}</li>`;
}

/** One site's row: its kind, name, spaces, occupancy and distance (the station page's parking half writes the same). */
export function parkingRow(lang: Lang, id: "parking" | "lorry", x: Readonly<Record<string, unknown>>): string {
  const p = BLOCKS_COPY[lang].place.parking;
  const kind = p.kind[PARKING_KIND[str(x["kind"]) ?? ""] ?? "other"];
  const name = str(x["name"]);
  const dist = num(x["distanceM"]);
  const occ = shownOccupancy(x);
  const free = occ === null ? null : num(occ["free"]);
  const total = occ === null ? null : num(occ["total"]);
  const state = parkingState(p, occ, free, total);
  const parts = [esc(kind), name === null ? "" : nameHtml(name), total === null ? "" : esc(fill(id === "lorry" ? p.truck : p.spaces, { n: total })), state === "" ? "" : `<span class="pcard__state">${esc(state)}</span>`, dist === null ? "" : esc(distanceText(lang, dist))].filter((t) => t !== "");
  return `<li>${parts.join(" · ")}${locationMap(lang, x["location"])}</li>`;
}

/** Parking (or lorry parking): the nearest sites, each with its spaces and, where the operator publishes it, its occupancy. */
function parkingCard(lang: Lang, id: "parking" | "lorry", r: BlockRead | null, ringM: number, now: Date, nearby: BlockRead | null = null, from: Point | null = null, bays: BlockRead | null = null, fold = false, page: string | null = null): CardView {
  const c = BLOCKS_COPY[lang].place;
  const p = c.parking;
  const title = c.title[id];
  if (r === null || !Array.isArray(r.data)) return failedView(lang);
  const { carParks, all, shown } = parkingRowsOf(id, r, nearby);
  const rows = shown?.rows ?? [];
  const pr = prBlock(lang, r, now, all.filter((x) => PR_FAMILIES.has(x["sourceFamily"])), rows, shown?.ringM ?? null);
  // OpenStreetMap's car parks in a block of their own (the city card only)
  const osm = carParks === null ? "" : osmParkingHtml(lang, carParks, [...rows, ...pr.rows], from);
  // the disabled-badge bays, a block of their own (the city card only)
  const bayBlock = id === "parking" ? baysHtml(lang, bays, now, page) : "";
  // the city's coach places and on-street bays, blocks of their own under their own credit (the city card only)
  const context = id === "parking" ? parkingContextHtml(lang, r) : "";
  if (rows.length === 0 && osm === "" && pr.html === "" && bayBlock === "" && context === "") return { state: "none", body: lead(fill(c.none, { d: ring(lang, ringM), list: title })) + staleHtml(lang, r, now), credits: footOf(lang, r, rows) };
  const withheld = rows.some((x) => x["termsRequired"] === true);
  // #891: each site with the amenities its publisher states, and the chips over the list (0.11.7 `parkingPiece`)
  // and what OpenStreetMap maps near it, a line of its own under the publisher's (#891 O3), credited once under the list;
  // never without that credit (ODbL § 4.3): an answer that does not credit OpenStreetMap shows no near line
  const nearsrc = nearSourceHtml(lang, r, rows);
  // and the charging site nearest it (Release B, `nearestCharging`), on a line of its own, credited by its own family's line (C3)
  // each row under its anchor (`<card>-r<k>`), which the place map's mark links (#1085 AC 2)
  const items = rows.map((x, k) => parkingRow(lang, id, x).replace(/^<li>/u, `<li id="${id}-r${String(k)}">`).replace(/<\/li>$/u, `${forecastHtml(lang, r, x, now)}${amenitiesHtml(lang, x["amenities"])}${nearsrc === "" ? "" : placeNearHtml(lang, x["nearbyAmenities"])}${placeChargerHtml(lang, x["nearestCharging"])}</li>`));
  const chips = amenityChipsHtml(lang, rows.map((x) => x["amenities"]));
  // occupancy the terms gate (`termsRequired`) is withheld: the row stands without it, and the line says where it is published
  const live = withheld || id === "lorry" ? note(p.noLive) : "";
  // row #32: the SID figures withheld here are the click's (#707): the gate names the point and the sites
  const gateAt = from === null ? "" : `${from.lat.toFixed(6)},${from.lon.toFixed(6)}`;
  const gate = id === "lorry" && withheld ? sidGateHtml(lang, gateAt, rows.filter((x) => x["termsRequired"] === true).flatMap((x) => (typeof x["id"] === "string" ? [x["id"]] : []))) : "";
  const main = shown === null ? "" : lead(fill(c.ring, { d: ring(lang, shown.ringM) })) + chips + cardList(items, fold) + (gate === "" ? live : gate) + nearsrc;
  return { state: "rows", body: main + pr.html + osm + bayBlock + context + staleHtml(lang, r, now), credits: footOf(lang, r, [...rows, ...nearChargerFamilies(rows), ...forecastFamilies(lang, r, rows, now)]) };
}

/**
 * A parking card's rows (today's rule): where OpenStreetMap maps a car park inside the first ring, no site beyond it is
 * listed (nor P+R NRW's); the main app's rows inside the ring of the nearest, at most three, P+R NRW's share-alike rows
 * never among them. The card and the place map's marks read the same rows.
 */
function parkingRowsOf(id: "parking" | "lorry", r: BlockRead, nearby: BlockRead | null) {
  const rowsOf = Array.isArray(r.data) ? r.data.filter(isObj) : [];
  const carParks = id === "parking" ? osmCarParksOf(r, nearby) : null;
  const osmHere = carParks !== null && carParks.rows.some((o) => (num(o["distanceM"]) ?? Infinity) <= PLACE_RINGS[0]);
  const all = rowsOf.filter((x) => !osmHere || (num(x["distanceM"]) ?? Infinity) <= PLACE_RINGS[0]);
  const shown = withinRing(all.filter((x) => !PR_FAMILIES.has(x["sourceFamily"])), PLACE_SHOWN);
  return { carParks, all, shown };
}

/**
 * OpenStreetMap's car parks around the point and the answer that credits them: the parking card's own read
 * (`listParkingOptions`' `meta.around.osmCarParks`, in the card's 5 km ring, null only for a lorry or rest-area read or a
 * key that may not read OpenStreetMap), else `listNearby`'s `osmParking`, which the API states only when `parking` is
 * asked (the place page asks the junctions and the needs: no extra read is made for it); null when neither holds a list.
 */
function osmCarParksOf(parking: BlockRead | null, nearby: BlockRead | null): { readonly rows: readonly Readonly<Record<string, unknown>>[]; readonly from: BlockRead } | null {
  const around = parking === null ? undefined : parking.meta.around?.["osmCarParks"];
  if (parking !== null && Array.isArray(around)) return { rows: around.filter(isObj), from: parking };
  if (nearby !== null && isObj(nearby.data) && Array.isArray(nearby.data["osmParking"])) return { rows: nearby.data["osmParking"].filter(isObj), from: nearby };
  return null;
}

/**
 * OpenStreetMap's car parks (`osmCarParksOf`), as the main app's parking card adds them: inside its first ring, none
 * within `OSM_TWIN_M` of a site listed above, at most `OSM_PARKING_SHOWN`, nearest first, with the database's credit
 * and the ODbL offer; "" when none.
 */
function osmParkingHtml(lang: Lang, carParks: { readonly rows: readonly Readonly<Record<string, unknown>>[]; readonly from: BlockRead }, listed: readonly Readonly<Record<string, unknown>>[], from: Point | null): string {
  const sites = listed.flatMap(named);
  const kept: Named[] = [];
  for (const o of carParks.rows) {
    const m = num(o["distanceM"]);
    const q = pointAt(o);
    if (m === null || m > PLACE_RINGS[0]) continue;
    const n: Named = { name: str(o["name"]), q, m };
    // a site listed above (`isOsmParkingTwin`), and an earlier OpenStreetMap car park of the same name (`foldOsmParking`)
    if (isTwin(n, sites) || kept.some((k) => k.q !== null && q !== null && sameParkingName(k.name, n.name) && metresBetween(k.q, q) <= OSM_SAME_SITE_M)) continue;
    kept.push(n);
  }
  const rows = kept.slice(0, OSM_PARKING_SHOWN);
  if (rows.length === 0) return "";
  const items = rows.map((o) => `<li>${nameHtml(o.name ?? "")} · ${esc(distanceText(lang, o.m) + compassOf(lang, from, o.q))}${mapPart(lang, o.q?.lat, o.q?.lon)}</li>`);
  return `<div class="pcard__osm">${note(BLOCKS_COPY[lang].mw.parking.osm)}${list(items, "osm")}${creditsFor(lang, carParks.from, new Set(["osm"]))}${offerHtml(lang)}</div>`;
}

type Named = { readonly name: string | null; readonly q: Point | null; readonly m: number };
const named = (x: Readonly<Record<string, unknown>>): Named[] => {
  const q = pointAt(x);
  return q === null ? [] : [{ name: str(x["name"]), q, m: 0 }];
};

/** Today's twin rule (`isOsmParkingTwin`): within `OSM_TWIN_M` of a listed site, or within `OSM_NAMED_TWIN_M` under its name. */
function isTwin(o: Named, sites: readonly Named[]): boolean {
  const q = o.q;
  if (q === null) return false;
  return sites.some((h) => {
    const d = metresBetween(h.q as Point, q);
    return d <= OSM_TWIN_M || (d <= OSM_NAMED_TWIN_M && sameParkingName(h.name, o.name));
  });
}

/** " südwestlich" after a distance: the eighth of the compass the row lies in, seen from the point (today's `bearingSuffix`); "" without both points or at the point itself. */
function compassOf(lang: Lang, from: Point | null, to: Point | null): string {
  if (from === null || to === null || (Math.abs(from.lat - to.lat) < 1e-6 && Math.abs(from.lon - to.lon) < 1e-6)) return "";
  const dx = (to.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180);
  const deg = ((Math.atan2(dx, to.lat - from.lat) * 180) / Math.PI + 360) % 360;
  return ` ${BLOCKS_COPY[lang].place.compass[Math.round(deg / 45) % 8] as string}`;
}

/**
 * P+R NRW's share-alike rows (CC BY-SA) as today's card holds them (`shareAlikeBlockHtml`): a block of their own after
 * the main list, its head saying they are held apart and not compared with the entries above; their own list inside the
 * card's ring (the main list's; with none, the nearest P+R row's), none that is a site the main list shows (today's twin
 * rule), at most three, each in today's share-alike row (`prRow`); then their own credit line and today's adapter
 * sentence with the CC BY-SA 4.0 link. Never counted in the main list.
 */
function prBlock(lang: Lang, r: BlockRead, now: Date, prRows: readonly Readonly<Record<string, unknown>>[], mainShown: readonly Readonly<Record<string, unknown>>[], ringM: number | null): { readonly html: string; readonly rows: readonly Readonly<Record<string, unknown>>[] } {
  const sites = mainShown.flatMap(named);
  const free = prRows.filter((x) => !isTwin({ name: str(x["name"]), q: pointAt(x), m: 0 }, sites));
  const reach = ringM ?? withinRing(free, PLACE_SHOWN)?.ringM ?? null;
  const rows = reach === null ? [] : free.filter((x) => (num(x["distanceM"]) ?? Infinity) <= reach).sort((a, b) => (num(a["distanceM"]) as number) - (num(b["distanceM"]) as number)).slice(0, PLACE_SHOWN);
  if (rows.length === 0) return { html: "", rows };
  const c = BLOCKS_COPY[lang].place;
  // the dataset's and the licence's own names, printed as names
  const names = { db: nameHtml("P+R NRW"), lic: nameHtml("CC BY-SA") };
  const adapter = `<p class="tile__licence" lang="${lang}">${fill(esc(c.sa.adapter), names)} <a href="${esc(ADAPTER_LICENCE.url)}" rel="license noopener noreferrer">${esc(ADAPTER_LICENCE.name)}</a></p>`;
  return { html: `<div class="pcard__osm"><p class="pcard__note"><strong>${fill(esc(c.prHead), names)}</strong></p>${list(rows.map((x) => prRow(lang, x).replace(/<\/li>$/u, () => `${forecastHtml(lang, r, x, now)}</li>`)), "ride")}${creditsFor(lang, r, new Set([...rows.flatMap((x) => str(x["sourceFamily"]) ?? []), ...forecastFamilies(lang, r, rows, now).map((x) => x.sourceFamily)]))}${adapter}</div>`, rows };
}

/**
 * One P+R NRW row, today's share-alike row: the kind in bold, the name, the spaces, the occupancy words, the distance
 * and the map. Today's rule for this database: its occupancy is never carried, so whatever figure an answer holds is
 * never shown, only the words that say so; the spaces are the total the answer publishes.
 */
function prRow(lang: Lang, x: Readonly<Record<string, unknown>>): string {
  const c = BLOCKS_COPY[lang].place;
  const kind = c.parking.kind[PARKING_KIND[str(x["kind"]) ?? ""] ?? "other"];
  const name = str(x["name"]);
  const total = isObj(x["occupancy"]) ? num(x["occupancy"]["total"]) : null;
  const q = pointAt(x);
  return `<li><strong>${esc(kind)}</strong>${name === null ? "" : ` · ${nameHtml(name)}`}${total === null ? "" : ` · ${esc(fill(c.parking.spaces, { n: total }))}`} · <span class="pcard__live pcard__live--stale">${esc(c.sa.notCarried)}</span> · ${esc(distanceText(lang, num(x["distanceM"]) as number))}${mapPart(lang, q?.lat, q?.lon)}</li>`;
}

/**
 * The city's coach places and on-street bays around the point (`meta.around.roadContext`), as today's city parking card
 * writes them (`roadContextHtml`, the two parking kinds): one block per kind in the answer's order, its head, each entry
 * with its name, the words of its facts and its distance, then the closing words (for the bays the count in the radius,
 * that a line may not be its whole street and the API holds back bays with a ban first, that no occupancy is published, and the signs on site bind) and the list's dates (`listDates`); then the entries' own credit. Never one of the car parks
 * and never "free". The city's German remark (fees, hours, longest stay) is quoted on every page, marked German.
 */
function parkingContextHtml(lang: Lang, r: BlockRead): string {
  const items = arr(r.meta.around?.["roadContext"]).filter(isObj);
  const kinds = [...new Set(items.map((i) => i["kind"]))].filter((k): k is "coach_parking" | "street_parking" => k === "coach_parking" || k === "street_parking");
  if (kinds.length === 0) return "";
  const c = BLOCKS_COPY[lang].place.rc;
  const fmt = (n: number): string => numberFormat(lang).format(n);
  const cap = (t: string): string => t.charAt(0).toLocaleUpperCase(lang) + t.slice(1);
  const wordsHtml = (k: "coach_parking" | "street_parking", i: Readonly<Record<string, unknown>>): string => {
    const facts = isObj(i["facts"]) ? i["facts"] : {};
    const variant = str(i["variant"]);
    if (k === "coach_parking") {
      const f = coachParkingFactsOf(str(i["detail"]), facts);
      return [
        esc(c.coach.variant[variant === "stop_only" ? "stop_only" : "parking"]),
        ...(f.coaches === null ? [] : [esc(pluralWith(lang, c.coach.coaches, f.coaches, { n: fmt(f.coaches) }))]),
        ...(f.remark === null ? [] : [quoteHtml(lang, BLOCKS_COPY[lang].place.said.city, f.remark)]),
      ].join("; ");
    }
    const sp = c.streetParking;
    const f = streetParkingFactsOf(variant, facts, num(i["partsInside"]));
    return esc([
      ...f.rules.map((x) => (x.times === null ? sp.rule[x.rule] : `${sp.rule[x.rule]} ${x.times === "unreadable" ? `(${sp.unreadable})` : parkingTimesText(x.times, sp.days)}`)),
      ...(f.maxMinutes === null ? [] : [fill(sp.maxStay, { min: fmt(f.maxMinutes) })]),
      ...(f.vehicles === null ? [] : [f.vehicles.map((v) => sp.vehicles[v]).join(", ")]),
      pluralWith(lang, sp.bays, f.bays, { n: fmt(f.bays) }),
    ].join("; "));
  };
  const blocks = kinds.map((k) => {
    const mine = items.filter((i) => i["kind"] === k);
    const dates = listDates(lang, mine);
    const rows = mine.map((i) => {
      const name = str(i["name"]);
      const m = num(i["distanceM"]);
      const q = pointAt(i);
      return `<li>${name === null ? "" : `${nameHtml(name)} `}(${wordsHtml(k, i)})${dates.row(i)}${m === null ? "" : ` · ${esc(distanceText(lang, m))}`}${mapPart(lang, q?.lat, q?.lon)}</li>`;
    });
    const total = num(mine.map((i) => i["kindTotal"])[0]);
    const sp = c.streetParking;
    const note =
      k === "coach_parking"
        ? `${cap(c.coach.onSite)}.`
        : `${total === null ? "" : `${cap(pluralWith(lang, sp.inRadius, total, { n: fmt(total), m: fmt(STREET_BAYS_RADIUS_M) }))}. `}${cap(sp.partial)}. ${cap(sp.noOccupancy)}. ${cap(sp.onSite)}.`;
    return `<div><p class="pcard__subhead">${esc(c.head[k])}</p>${list(rows, k)}<p class="tile__note">${esc(note)}</p>${dates.line}</div>`;
  });
  const families = new Set(items.map((i) => str(i["sourceFamily"])).filter((f): f is string => f !== null));
  return blocks.join("") + creditsFor(lang, r, families);
}

/** A bay's address, today's `bayAddress`: the street with its number (not twice), then postcode and town. */
function bayAddress(b: Readonly<Record<string, unknown>>): string {
  const street = str(b["street"]) ?? "";
  const no = str(b["houseNumber"]);
  const withNo = no !== null && !street.endsWith(` ${no}`) ? `${street} ${no}`.trim() : street;
  const town = [str(b["postcode"]), str(b["city"])].filter((x): x is string => x !== null && x !== "").join(" ");
  return [withNo, town].filter((x) => x !== "").join(", ");
}

/**
 * The disabled-badge bays block, as today's city parking card writes it (`disabledBaysBlockHtml`): its head ("(Sensor)"
 * only when every bay counted has one), the nearest bays with their address, their state and their distance, the counts
 * over the radius, the permit sentence, and its own credit; "" when no bay is near or the read failed.
 */
function baysHtml(lang: Lang, r: BlockRead | null, now: Date, page: string | null): string {
  if (r === null || !isObj(r.data)) return "";
  const bays = arr(r.data["bays"]).filter(isObj);
  if (bays.length === 0) return "";
  const w = BLOCKS_COPY[lang].place.bays;
  const counts = isObj(r.data["counts"]) ? r.data["counts"] : {};
  const n = (k: string): number => num(counts[k]) ?? 0;
  const rules: ForeignText[] = [];
  const items = bays.map((b) => {
    const address = bayAddress(b);
    const at = instant(b["messageAt"]);
    const t = at === null ? null : berlinWhen(lang, at, now);
    const rule: ForeignText | null = b["sensor"] === true || str(b["reservedWhen"]) === null ? null : { original: str(b["reservedWhen"]) ?? "", translation: translationOf(b["reservedWhenTranslation"]) };
    if (rule !== null) rules.push(rule);
    // days and hours: a rule without a translation is still read, so it stands as published, quoted in German
    const reserved = rule === null ? null : showsOriginal(lang) ? esc(rule.original) : (foreignHtml(lang, rule, { marked: false }) ?? `<q lang="de">${esc(rule.original)}</q>`);
    // a sensor-less site says its count and times, never free and never "no reading"
    const state =
      b["sensor"] !== true
        ? `<span class="pcard__live pcard__live--stale">${fillHtml(w.site, { when: reserved === null ? "" : fillHtml(w.siteWhen, { w: reserved }) }, { n: num(b["spaces"]) ?? 1 })}</span>`
        : b["state"] === "free" || b["state"] === "occupied"
          ? `<span class="pcard__live">${esc(fill(w[b["state"]], { t: t ?? "?" }))}</span>`
          : `<span class="pcard__live pcard__live--stale">${esc(t === null ? w.none : fill(w.stale, { t }))}</span>`;
    const m = num(b["distanceM"]);
    // no distance is never written as one
    return `<li>${address === "" ? "" : `${nameHtml(address)} · `}${state}${m === null ? "" : ` · ${esc(distanceText(lang, m))}`}${mapPart(lang, num(b["lat"]), num(b["lon"]))}</li>`;
  });
  const d = distanceText(lang, BAY_RADIUS_M);
  const line = [
    ...(n("sensors") === 0 ? [] : [fill(w.counts, { d, n: n("sensors"), free: n("free"), occupied: n("occupied") })]),
    ...(n("staticSites") === 0 ? [] : [fill(w.siteCounts, { d, sites: n("staticSites"), spaces: n("staticSpaces") })]),
  ].join(" ");
  const families = new Set(bays.map((b) => str(b["sourceFamily"])).filter((f): f is string => f !== null));
  const notes = foreignNotes(lang, rules, { href: page === null ? null : `${placePath("de", page)}#pcard-parking`, of: BLOCKS_COPY[lang].place.title.parking, germanOnly: "" });
  return (
    `<div class="pcard__osm"><p class="pcard__note"><strong>${esc(n("staticSites") === 0 ? w.head : w.headStatic)}</strong></p>${list(items, "bays")}` +
    `<p class="pcard__note">${esc(`${line} ${n("sensors") === 0 ? w.permitOnly : w.permit}`.trim())}</p>${notes.map((n1) => `<p class="pcard__note">${n1}</p>`).join("")}${creditsFor(lang, r, families)}</div>`
  );
}

/**
 * Each road row's anchor: the event's (the same on every language's page, whatever the order); a row of no event, or a
 * second row of the same event, keeps its place (an id is never written twice). The roads card and the map share it.
 */
function roadAnchorsOf(rows: readonly Situation[]): readonly string[] {
  const ids = new Set<string>();
  return rows.map((s, i) => {
    const key = (s.eventKey ?? "") === "" ? null : messageAnchor(s.eventKey ?? "");
    const id = key === null || ids.has(key) ? `pr-${String(i)}` : key;
    ids.add(id);
    return id;
  });
}

/** #715 (prod 0.11.7): Autobahn GmbH's rows on a motorway are the motorways card's, moved there from the roads card, not copied. */
const AUTOBAHN_CARD_FAMILIES: ReadonlySet<string> = new Set(["autobahn", "bab_messages"]);
const isAutobahnCardRow = (s: Situation): boolean => AUTOBAHN_CARD_FAMILIES.has(s.sourceFamily) && /^A[1-9]\d{0,2}$/u.test((s.road ?? "").trim());

type RoadRow = { readonly s: Situation; readonly anchor: string };
/**
 * The road read's rows with their anchors, split between the roads card and the motorways card (#715), each card's
 * first `PLACE_LIMITS.roads`; none when the read failed. The anchors are the whole answer's, so a row keeps its anchor
 * whichever card lists it. `listed` is the roads card's rows as prod 0.11.7 listed them (`roadListedOf`); `roads` stays
 * every row, for the counted line (#1310 B3: what the radius holds, never only the listed rows).
 */
function roadRowsOf(r: BlockRead | null, at: Point | null = null): { readonly roads: readonly RoadRow[]; readonly listed: readonly RoadRow[]; readonly motorways: readonly RoadRow[] } | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["situations"])) return null;
  const all = r.data["situations"].filter(isObj) as unknown as readonly Situation[];
  const anchors = roadAnchorsOf(all);
  const rows = all.map((s, i) => ({ s, anchor: anchors[i]! }));
  const roads = rows.filter((x) => !isAutobahnCardRow(x.s)).slice(0, PLACE_LIMITS.roads);
  return { roads, listed: roadListedOf(roads, at), motorways: rows.filter((x) => isAutobahnCardRow(x.s)).slice(0, PLACE_LIMITS.roads) };
}

/** The kinds that ask for attention (the main app's `ATTENTION_KINDS`): the nearest of them is listed even when it is not among the first rows. */
const ROAD_ATTENTION_KINDS: ReadonlySet<Situation["kind"]> = new Set(["closure", "accident", "jam"]);
/** A text that starts with a motorway number: `A1`, `A 3`, `BAB 7` (the main app's `MOTORWAY_WORDS`). */
const MOTORWAY_WORDS = /^(?:BAB\s?|A\s?)\d{1,3}(?!\d)/u;
/**
 * A street message (#711 C2, the main app's `isStreetMessage`): one on no motorway — neither its road number nor, when
 * the publisher gave none, its headline starts with an `A…` number.
 */
const isStreetRow = (s: Situation): boolean => ((s.road ?? null) !== null ? !MOTORWAY_WORDS.test(s.road ?? "") : !MOTORWAY_WORDS.test(s.headline.trim()));

/**
 * The roads card's rows as prod 0.11.7 listed them (the main app's `roadSelection`, #564, #711): the rows with a point,
 * nearest first, inside the ring of the nearest (`PLACE_RINGS`); the first `PLACE_SHOWN`, then the nearest closure,
 * accident or jam when none of those is one, and the nearest street message when none of them is one. A place whose
 * point is not known keeps the API's order under the same rule.
 */
function roadListedOf(rows: readonly RoadRow[], at: Point | null): readonly RoadRow[] {
  const placed = rows
    .map((x, i) => ({ x, i, m: at === null ? 0 : x.s.location === null ? null : metresBetween(at, x.s.location) }))
    .filter((y): y is { x: RoadRow; i: number; m: number } => y.m !== null)
    .sort((a, b) => a.m - b.m || a.i - b.i);
  const nearest = placed[0];
  if (nearest === undefined) return [];
  const ring = PLACE_RINGS.find((d) => nearest.m <= d) ?? PLACE_RINGS[2];
  // one row per site (0.11.7's `foldRoadSites`): a site's per-direction and per-ramp items are one row, under its anchor
  const inRing = foldRoadSites(
    placed.filter((y) => y.m <= ring).map((y) => y.x),
    (x) => x.s,
  ).map((site) => ({ s: siteSituation(site, (x) => x.s), anchor: site.first.anchor }));
  const listed = inRing.slice(0, PLACE_SHOWN);
  for (const want of [(s: Situation): boolean => ROAD_ATTENTION_KINDS.has(s.kind), isStreetRow]) {
    if (listed.some((x) => want(x.s))) continue;
    const extra = inRing.find((x) => want(x.s));
    if (extra !== undefined) listed.push(extra);
  }
  return listed;
}

/**
 * Road situations as the place card lists them (`roadListedOf`): nearest first inside the ring of the nearest, one row
 * per site, the nearest attention row and street message never crowded out. The station's traffic card lists by it.
 */
export function listedRoadSituations(rows: readonly Situation[], at: Point | null): readonly Situation[] {
  return roadListedOf(
    rows.map((s, i) => ({ s, anchor: String(i) })),
    at,
  ).map((x) => x.s);
}

/** A card's road rows as the place page lists them: the shared entry, each under its anchor. */
function roadItems(lang: Lang, r: BlockRead, rows: readonly RoadRow[], page: string | null): readonly string[] {
  const at = atOf(r);
  return rows.map(({ s, anchor: id }) => {
    // a row of a headline alone (no description) says the headline as its message: quoted on the German page, on a
    // translated page the German-only line linked to it, never the German words themselves
    // (a word of ViaFrei's own is no message of the publisher's: the what line says it)
    const title = publishedHeadline(s);
    const said = (s.description ?? "").trim() === "" ? { ...s, description: title } : s;
    const text = messageTextHtml(lang, said, page === null ? null : `${placePath("de", page)}#${id}`);
    // the German page quotes the description alone: the publisher's headline stands in the row's what line
    const headline = showsOriginal(lang) && text !== null ? title : "";
    const what = headline === "" || headline === (said.description ?? "").trim() ? {} : { what: `${whatText(lang, s)} · ${headline}` };
    const entry = { situation: s, sources: sourcesOfSituation(r.meta.attribution, s), ...what, ...(text === null ? {} : { wordingHtml: text.line, tail: text.fold }) };
    return `<li id="${id}">${entryHtml(lang, entry, at)}</li>`;
  });
}

/** The roads card's three counted kinds, in the order the summary names them. */
const ROAD_KINDS = ["closures", "jams", "roadworks"] as const;
export type RoadCounts = Readonly<Record<(typeof ROAD_KINDS)[number], number>>;

/**
 * Owner 2026-12-21: the roads card's summary names the kinds it counted first, in their order (closures, jams and
 * accidents, roadworks), each with its plural form, then the ring; the kinds it did not count follow in one "none"
 * clause, never with a source missing (`gap`): the card then says so. Closures listed
 * that are not in force are not counted, and then none is said to be missing: `idle` is the sentence for a card that holds
 * nothing else ("nothing in force is reported"). Nothing counted is one sentence for the ring. "2 ремонта в радиусе 5,0 km; перекрытий, пробок и аварий нет".
 */
export function roadsSummary(lang: Lang, n: RoadCounts, d: string, gap = false, idle: string | null = null): string {
  const c = BLOCKS_COPY[lang].place;
  const ring = fill(c.ring, { d });
  const some = ROAD_KINDS.filter((k) => n[k] > 0);
  const none = ROAD_KINDS.filter((k) => n[k] === 0 && !(k === "closures" && idle !== null));
  if (some.length === 0 && idle !== null) return idle;
  if (some.length === 0) return gap ? BLOCKS_COPY[lang].gap.note : fill(c.roads.allNone, { ring });
  const counts = some.map((k) => plural(lang, c.roads.n[k], n[k])).join(", ");
  const said = fill(c.roads.some, { counts, ring });
  if (none.length === 0 || gap) return said;
  // each zero kind's nouns (jams: jams and accidents), joined as the language lists them ("or"; "and" where its negation reads so)
  const kinds = listFormat(TAGS[lang], { style: "long", type: c.roads.list === "conjunction" ? "conjunction" : "disjunction" }).format(none.flatMap((k) => c.roads.zero[k]));
  return fill(c.roads.both, { some: said, none: fill(c.roads.none, { kinds }) });
}
/** Whether a row is a closure in force: what makes its card urgent. */
const shut = (s: Situation, now: Date): boolean => (s.kind === "closure" || s.blocked) && rowNow(s, now) === "in_force";

/** The sources that say something of their data at the place (`road-statements.ts`), but Autobahn GmbH's two and those of the road context, which have their own card and block. */
function statingRows(r: BlockRead): readonly { readonly sourceFamily: string }[] {
  const context = new Set(arr(r.meta.around?.["roadContext"]).map((x) => (isObj(x) ? x["sourceFamily"] : null)));
  return statingFamilies(r, (f) => AUTOBAHN_CARD_FAMILIES.has(f) || context.has(f)).map((sourceFamily) => ({ sourceFamily }));
}

/**
 * Roads: the messages around the point, each row the shared entry (the motorway pages' own), a message's own text as
 * prod web 0.11.7 printed it (`messageTextHtml`): on another language's page linked to its row on the German page of
 * `page` (the same rows in the same order in every language), and the translation's note under the list.
 * `around`: the city's measured traffic and the road context (#306, #307), blocks of their own after the card's own rows.
 */
function roadsCard(lang: Lang, r: BlockRead | null, around: string, now: Date, page: string | null, at: Point | null, fold = false): CardView {
  const c = BLOCKS_COPY[lang].place;
  const split = roadRowsOf(r, at);
  if (r === null || split === null) return failedView(lang, c.error, around);
  const rows = split.roads.map((x) => x.s);
  const gap = lacksSources(r);
  const d = ring(lang, PLACE_RINGS_M.roads);
  // Release B: the lorry networks' block (`include=lorry`), under the messages; none from an answer without it
  const lorry = placeLorry(lang, r);
  // no row: every source the answer names is credited, unless the lorry networks' credits stand in the foot
  if (rows.length === 0) return { state: "none", body: lead(gap ? BLOCKS_COPY[lang].gap.note : fill(c.roads.clear, { d })) + lorry.html + staleHtml(lang, r, now) + around, credits: footOf(lang, r, lorry.foot.length === 0 ? [] : statingRows(r), true, lorry) };
  const n = (k: (s: Situation) => boolean): number => rows.filter(k).length;
  const idle = rows.some((s) => s.kind === "closure" && rowNow(s, now) !== "in_force");
  const counts = roadsSummary(lang, { closures: n((s) => s.kind === "closure" && rowNow(s, now) === "in_force"), jams: n((s) => s.kind === "jam" || s.kind === "accident"), roadworks: n((s) => s.kind === "roadworks") }, d, gap, idle ? fill(BLOCKS_COPY[lang].mw.ampel.greenListed, { t: berlinWhen(lang, atOf(r), now) }) : null);
  const missing = gap && counts !== BLOCKS_COPY[lang].gap.note ? `<p class="pcard__note">${esc(BLOCKS_COPY[lang].gap.note)}</p>` : "";
  const items = roadItems(lang, r, split.listed, page);
  const note = translatedNoteHtml(lang, split.listed.map((x) => x.s));
  return { state: "rows", body: lead(counts) + cardList(items, fold) + missing + limitsUnsaidHtml(lang, split.listed.map((x) => x.s)) + (note === null ? "" : `<p class="pcard__note">${note}</p>`) + lorry.html + staleHtml(lang, r, now) + around, credits: footOf(lang, r, [...rows, ...statingRows(r)], true, lorry), attention: rows.some((s) => shut(s, now)) };
}

/**
 * The motorways near the point, nearest first, each at its nearest junction (Release B's `motorways`, the three
 * nearest with their lamp; else `listNearby`'s junctions), the junction a link to the motorway's page centred on it
 * (prod 0.11.7, #1000), and under
 * them Autobahn GmbH's rows near the place, moved here from the roads card (prod 0.11.7, #715), credited beside the
 * junctions' lines by the road read's own.
 */
function motorwaysCard(lang: Lang, r: BlockRead | null, now: Date, roads: BlockRead | null = null, page: string | null = null, fold = false): CardView {
  const c = BLOCKS_COPY[lang].place;
  const near = roads === null ? [] : (roadRowsOf(roads)?.motorways ?? []);
  const nearBlock = roads === null || near.length === 0 ? "" : `<div class="pcard__near"><p class="pcard__subhead">${esc(c.motorways.near)}</p>${list(roadItems(lang, roads, near, page), "near")}</div>`;
  const nearNote = translatedNoteHtml(lang, near.map((x) => x.s));
  const nearHtml = nearBlock + limitsUnsaidHtml(lang, near.map((x) => x.s)) + (nearBlock === "" || nearNote === null ? "" : `<p class="pcard__note">${nearNote}</p>`);
  const nearFoot = roads === null || near.length === 0 ? "" : footLines(lang, roads, near.map((x) => x.s), false);
  const urgent = near.some((x) => shut(x.s, now));
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["junctions"])) return failedView(lang);
  // `centred`: the junction is the location code list's (Release B's motorways), whose exits the motorway pages are;
  // a junction of the nearby answer's own list is named, not linked
  const nearest = new Map<string, { readonly name: string; readonly no: string | null; readonly distanceM: number; readonly centred: boolean; readonly location: unknown }>();
  const rowsOfMw = Array.isArray(r.data["motorways"]) ? r.data["motorways"].filter(isObj) : null;
  // Release B answers the nearest motorways themselves, each at its nearest junction; an answer without them is
  // judged from the junctions it lists
  for (const m of rowsOfMw ?? []) {
    const road = str(m["road"]);
    const j = isObj(m["junction"]) ? m["junction"] : null;
    const name = j === null ? null : str(j["name"]);
    const dist = j === null ? null : num(j["distanceM"]);
    if (road !== null && name !== null && dist !== null && /^A\d{1,3}$/u.test(road) && !nearest.has(road)) nearest.set(road, { name, no: j === null ? null : str(j["number"]), distanceM: dist, centred: true, location: j === null ? null : j["location"] });
  }
  if (nearest.size === 0) for (const j of r.data["junctions"].filter(isObj)) {
    const road = str(j["road"]);
    const name = str(j["name"]);
    const dist = num(j["distanceM"]);
    if (road === null || name === null || dist === null || !/^A\d{1,3}$/u.test(road)) continue;
    const had = nearest.get(road);
    if (had === undefined || dist < had.distanceM) nearest.set(road, { name, no: str(j["number"]), distanceM: dist, centred: false, location: j["location"] });
  }
  const d = ring(lang, PLACE_RINGS_M.nearby);
  // each row's lamp as 0.11.7's dot, the road's own (its catalogue row, `motorways[].motorway.lamp`): the contract
  // states no junction-local lamp (0.11.7 judged one; a Release B row, dropped for its cost per bundle); grey when the
  // answer states none; none from an answer that carries no `motorways` (a read that did not ask them)
  const lampOf = (road: string): string => {
    if (rowsOfMw === null) return "";
    const row = rowsOfMw.find((m) => m["road"] === road);
    const l = row !== undefined && isObj(row["motorway"]) ? row["motorway"]["lamp"] : null;
    return ` · ${lampHtml(lang, lampOn(r, isLamp(l) ? l : null))}`;
  };
  // the operator's switched strategies on the motorways listed (`motorways[].plans`), each line naming its motorway; an
  // old answer states none as in force
  const switched = r.stale ? NO_STRATEGIES : nearbyStrategies(rowsOfMw, now);
  const strategies = strategiesHtml(lang, switched, r, now, true);
  const strategyBlock = strategies === "" ? "" : `<div class="pcard__near">${strategies}</div>`;
  const strategyRows = [...strategyFamilies(switched)].map((sourceFamily) => ({ sourceFamily }));
  const foot = (rows: readonly unknown[]): string => sourcesFoot(lang, footLines(lang, r, [...rows, ...strategyRows]) + nearFoot);
  if (nearest.size === 0) return { state: "none", body: lead(fill(c.none, { d, list: c.title.motorways })) + nearHtml + staleHtml(lang, r, now), credits: foot(r.data["junctions"]), attention: urgent };
  const items = [...nearest.entries()]
    .sort((a, b) => a[1].distanceM - b[1].distanceM)
    .map(([road, j]) => {
      const exit = j.centred ? `<a href="${esc(motorwayExitPath(lang, road, exitSlug({ no: j.no, name: j.name })))}">${nameHtml(j.name)}</a>` : nameHtml(j.name);
      return `<li><a class="shield" href="${esc(motorwayPath(lang, road))}" translate="no">${esc(road)}</a> · ${exit} · ${esc(distanceText(lang, j.distanceM))}${locationMap(lang, j.location)}${lampOf(road)}</li>`;
    });
  // prod 0.11.7's links line: all reports on the nearest motorway, then the index of every motorway
  const first = [...nearest.entries()].sort((a, b) => a[1].distanceM - b[1].distanceM)[0]?.[0];
  const index = `<a href="${esc(pathFor("motorways", lang))}">${esc(c.motorways.indexLink)}</a>`;
  const links = `<p class="pcard__links">${first === undefined ? "" : `<a href="${esc(motorwayPath(lang, first))}">${esc(fill(c.motorways.pageLink, { road: first }))}</a> · `}${index}</p>`;
  return { state: "rows", body: lead(fill(c.motorways.lead, { d })) + cardList(items, fold) + nearHtml + strategyBlock + staleHtml(lang, r, now) + links, credits: foot(r.data["junctions"]), attention: urgent };
}

/**
 * Charging: the nearest sites, each the main app's block (`chargingBlockHtml`, #1118): who and where, the power with
 * its class, the points and plugs, the live dots and words (or an ended source's line), the bay and the register
 * marker. The main app's order: an ended source's site yields `ENDED_SOURCE_YIELD_M` to a current one (#884), a site
 * whose every point is out of order comes last (#810). "No status data" is explained only where a site shows it.
 * On a charging site's own page (`own`) the site is no row of its card and no line of its sources (the main app's
 * `withoutOwnCharging`, then its credits of the rows shown): the rows the card holds, without the site.
 */
function chargingCard(lang: Lang, r: BlockRead | null, now: Date, own: OwnSite | null = null, ev?: PlaceChargingFilter, fold = false): CardView {
  const c = BLOCKS_COPY[lang].place;
  const k = c.charging;
  const filtered = ev === undefined ? null : filteredChargingCard(lang, ev, now, own, fold);
  if (filtered !== null && filtered.rows !== null) return filtered.rows;
  if (r === null || !Array.isArray(r.data)) return failedView(lang);
  const intro = filtered?.intro ?? "";
  // the main app's rows: without the page's own site, inside the ring of the nearest, at most three; the main app
  // credits the rows it shows, so the page's own site, left out, is not credited either
  const sites = r.data.filter(isObj);
  const others = withoutOwnSite(sites, own);
  const shown = withinRing(others, PLACE_SHOWN);
  const kept = shown?.rows ?? [];
  const d = ring(lang, shown?.ringM ?? PLACE_RINGS_M.charging);
  if (kept.length === 0) return { state: "none", body: lead(fill(c.none, { d, list: c.title.charging })) + intro + staleHtml(lang, r, now), credits: footOf(lang, r, kept, others.length === sites.length) };
  const { items: rowsHtml, unknown } = chargingItems(lang, kept, now);
  const items = anchoredRows(rowsHtml);
  return { state: "rows", body: lead(fill(c.ring, { d })) + intro + cardList(items, fold) + (unknown ? note(k.unknownNote) : "") + staleHtml(lang, r, now), credits: footOf(lang, r, kept, false) };
}

/**
 * #1081 (0.11.7's place card): the charging filter over the card's circle (`CHARGING_CARD_RADIUS_M`). `circle` is a read
 * of the circle asked for at most `limit` sites (the card's own read on a page with no choice; under a choice the
 * circle's read, `PLACE_CHARGING_CIRCLE`); fewer sites than `limit` is the whole circle. `narrowed` is the read narrowed
 * to the filter as the API keeps it, asked only under a choice. The page filters the circle's sites itself, as the
 * station page does.
 */
export type PlaceChargingFilter = { readonly filter: ChargingFilter; readonly circle: BlockRead | null; readonly limit: number; readonly narrowed?: BlockRead | null };
/** The most sites one circle read holds (the API's `limit` maximum for `listChargingOptions`): a read under it held the whole circle. */
const PLACE_CHARGING_CIRCLE = 100;
/** The circle read of a place's charging filter. */
const placeChargingCircleQuery = (at: string) => ({ at, radius_m: CHARGING_CARD_RADIUS_M, limit: PLACE_CHARGING_CIRCLE });

/**
 * The reads a charging filter adds at `at`, asked beside the cards' own: none with no choice (the bar is drawn from the
 * card's own read, so a page with no choice reads nothing more than its cards); under a choice, a person's view kept out
 * of every index, the circle's read and the API's read narrowed to the choice.
 */
export function placeChargingReads(cache: ApiCache, lang: Lang, at: string, filter: ChargingFilter, t: { readonly timeoutMs?: number }): Promise<{ readonly circle: BlockRead | null; readonly narrowed: BlockRead | null } | null> {
  if (!isChargingFiltered(filter)) return Promise.resolve(null);
  const q = placeChargingCircleQuery(at);
  return Promise.all([readBlock(cache, lang, CHARGING_LIST_PATH, q, t), readBlock(cache, lang, CHARGING_LIST_PATH, { ...q, ...chargingApiQueryOf(filter) }, t)]).then(([circle, narrowed]) => ({ circle, narrowed }));
}

/** The charging card's filter (`PlaceChargingFilter`) from the card's own read and the filter's reads (`placeChargingReads`). */
export function placeChargingFilter(filter: ChargingFilter, card: BlockRead | null | undefined, extra: { readonly circle: BlockRead | null; readonly narrowed: BlockRead | null } | null): PlaceChargingFilter {
  return extra === null ? { filter, circle: card ?? null, limit: CHARGING_CARD_LIMIT } : { filter, circle: extra.circle, limit: PLACE_CHARGING_CIRCLE, narrowed: extra.narrowed };
}

/**
 * The filter's share of the charging card (0.11.7's `chargingPiece`): over a circle read whole, the circle's summary,
 * the bar and what the filter did (`intro`, set over the card's own rows when nothing is chosen); under a choice the
 * card itself (`rows`): the nearest sites the filter keeps (inside the ring of the nearest, at most `PLACE_SHOWN`) or,
 * when none, the sentence naming the filters and the way back. A circle the read does not hold whole offers no bar
 * (its counts would be short); a choice is then the API's narrowed read, the page's rule for the rest. Null: no
 * filter to draw (the circle's read failed and nothing is chosen).
 */
function filteredChargingCard(lang: Lang, ev: PlaceChargingFilter, now: Date, own: OwnSite | null, fold: boolean): { readonly intro: string; readonly rows: CardView | null } | null {
  const c = BLOCKS_COPY[lang].place;
  const anchor = "pcard-charging";
  const circle = ev.circle !== null && Array.isArray(ev.circle.data) ? ev.circle : null;
  const whole = circle !== null && (circle.data as unknown[]).length < ev.limit;
  const chosen = isChargingFiltered(ev.filter);
  const narrowed = !whole && chosen && ev.narrowed !== undefined && ev.narrowed !== null && Array.isArray(ev.narrowed.data) ? ev.narrowed : null;
  const from = whole ? circle : narrowed;
  if (from === null) return null;
  const sites = withoutOwnSite((from.data as unknown[]).filter(isObj), own);
  const v = chargingViewOf(sites, ev.filter, CHARGING_CARD_RADIUS_M);
  const intro = whole ? chargingSummaryHtml(lang, v) + chargingFilterBarHtml(lang, v, anchor) + chargingFilterSummaryHtml(lang, v, now) : "";
  if (!chosen) return { intro, rows: null };
  const shown = withinRing(v.shown, PLACE_SHOWN);
  const kept = shown?.rows ?? [];
  const d = ring(lang, shown?.ringM ?? CHARGING_CARD_RADIUS_M);
  if (kept.length === 0) return { intro, rows: { state: "none", body: lead(fill(c.ring, { d })) + intro + chargingNoMatchHtml(lang, v, anchor) + staleHtml(lang, from, now), credits: footOf(lang, from, [], true) } };
  const { items, unknown } = chargingItems(lang, kept, now);
  return { intro, rows: { state: "rows", body: lead(fill(c.ring, { d })) + intro + cardList(anchoredRows(items), fold) + (unknown ? note(c.charging.unknownNote) : "") + staleHtml(lang, from, now), credits: footOf(lang, from, kept, false) } };
}

/** Each charging row under its anchor (`charging-r<k>`), which the place map's mark links (#1085 AC 2). */
const anchoredRows = (rows: readonly string[]): readonly string[] => rows.map((x, k) => x.replace(/^<li>/u, `<li id="charging-r${String(k)}">`));

/** The rows without the page's own charging site (the main app's `withoutOwnCharging`); all of them when there is none. */
function withoutOwnSite<T extends Readonly<Record<string, unknown>>>(rows: readonly T[], own: OwnSite | null): readonly T[] {
  return rows.filter((x) => {
    const s = siteOf(x);
    return s === null || !isOwnSite(s, own);
  });
}

/** The charging sites' blocks in the main app's order, and whether one shows "no status data" (the station page's charging half writes the same). */
export function chargingItems(lang: Lang, rows: readonly Readonly<Record<string, unknown>>[], now: Date): { readonly items: readonly string[]; readonly unknown: boolean; readonly order: readonly Readonly<Record<string, unknown>>[] } {
  const sites = rows.flatMap((x) => {
    const s = siteOf(x);
    const metres = num(x["distanceM"]);
    return s === null ? [] : [{ s, metres, x }];
  });
  const rank = (x: { readonly s: Site; readonly metres: number | null }): number => (x.metres ?? 0) + (x.s.ended === null ? 0 : ENDED_SOURCE_YIELD_M);
  const dead = (x: { readonly s: Site }): number => (x.s.ended === null && x.s.points.length > 0 && x.s.points.every((p) => p.state === "out_of_order") ? 1 : 0);
  const shown = [...sites].sort((a, b) => rank(a) - rank(b)).sort((a, b) => dead(a) - dead(b));
  const items = shown.map(({ s, metres }) => {
    const where = `${metres === null ? "" : esc(distanceText(lang, metres))}${chargingMapPart(lang, s)}`;
    return `<li>${chargingBlockHtml(lang, s, now, where, s.slug === null ? null : energyPath("charging", lang, s.slug))}</li>`;
  });
  const unknown = shown.some(({ s }) => s.ended === null && s.points.some((x) => x.published) && tallyOf(s.points).unknown > 0);
  return { items, unknown, order: shown.map(({ x }) => x) };
}

/** The charging site whose page the cards stand on: its page slug. */
export type OwnSite = { readonly slug: string };
/** A row is the page's own site when it carries the page's slug (the main app's `withoutOwnCharging`: by slug alone). */
export const isOwnSite = (s: { readonly slug: string | null }, own: OwnSite | null): boolean => own !== null && s.slug === own.slug;

/** The rows the card reads at the point itself, the ended checks left out: the official ones, then OpenStreetMap's. */
function ringSpeedRows(r: BlockRead | null, now: Date): { readonly official: readonly Row[]; readonly osm: readonly Row[] } | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["official"]) || !Array.isArray(r.data["osm"])) return null;
  const official = speedRowsOn(arr(r.data["official"]), now).filter(isObj).slice(0, PLACE_LIMITS.speed);
  return { official, osm: arr(r.data["osm"]).filter(isObj).slice(0, PLACE_LIMITS.speed - official.length) };
}

/** Whether the speed card lists rows by street alone: its chip then names no radius, since such a row has no distance. */
const listsStreets = (reads: Pick<PlaceCardReads, "speed" | "speedTown">, now: Date): boolean => {
  const ring = ringSpeedRows(reads.speed, now);
  return ring !== null && townSpeedRows(reads.speedTown, ring.official, now).rows.length > 0;
};

/**
 * One line per located site, and per street, direction, check and limit for the rows with no point: those that would read
 * the same are one line, an announced check's days joined on it. A row of a list over a year old says which year's it is, so it never reads as a current camera.
 */
function speedItems(lang: Lang, rows: readonly Row[], pageOf: (x: Row) => string | null, now: Date): string[] {
  const s = BLOCKS_COPY[lang].place.speed;
  const lines = new Map<string, { readonly head: string; readonly tail: string; readonly days: Set<string> }>();
  for (const x of rows) {
    const kind = str(x["kind"]);
    const enforces = str(x["enforces"]);
    const where = checkPlace(x);
    const direction = checkedDirection(x);
    const limit = num(x["limitKmh"]);
    const lorry = num(x["lorryLimitKmh"]);
    const old = oldListOf(x, now);
    const head = [
      kind !== null && kind in s.kinds ? `<strong>${esc(s.kinds[kind as keyof typeof s.kinds])}</strong>` : "",
      where === null ? esc(s.unnamed) : nameHtml(where),
      direction === null ? "" : esc(fill(s.direction, { d: "\u0000" })).replace("\u0000", () => nameHtml(direction)),
    ].filter((t) => t !== "").join(" · ");
    const facts = [
      enforces !== null && enforces in s.enforces ? esc(s.enforces[enforces as keyof typeof s.enforces]) : "",
      limit === null ? "" : esc(`${String(limit)} km/h`),
      lorry === null ? "" : esc(`${s.hgv} ${String(lorry)} km/h`),
      old === null ? "" : esc(fill(old.yearly ? s.yearly : s.stale, { year: old.year })),
      ...speedFactsHtml(lang, x, pageOf(x)),
    ].filter((t) => t !== "");
    const tail = facts.map((t) => ` · ${t}`).join("") + locationMap(lang, x["location"]);
    const days = checkDays(lang, x, now);
    // a located site is a site of its own; rows by street that read the same tell the reader one thing
    const key = isObj(x["location"]) ? `site ${String(lines.size)}` : `${head}\u0000${tail}`;
    const line = lines.get(key) ?? { head, tail, days: new Set<string>() };
    if (days !== null) line.days.add(days);
    lines.set(key, line);
  }
  return [...lines.values()].map((l) => `<li>${l.head}${l.days.size === 0 ? "" : ` · ${esc([...l.days].join("; "))}`}${l.tail}</li>`);
}

/** `town`: the town's official list by its key, whose rows by street stand after the located official ones. */
function speedCard(lang: Lang, r: BlockRead | null, town: BlockRead | null | undefined, now: Date, fold = false): CardView | null {
  const c = BLOCKS_COPY[lang].place;
  const s = c.speed;
  const ring = ringSpeedRows(r, now);
  if (r === null || ring === null) return failedView(lang);
  const streets = townSpeedRows(town, ring.official, now);
  const official = [...ring.official, ...streets.rows];
  const rows = [...official, ...ring.osm];
  // no site in the ring and none by street: no card, as prod 0.11.7's digest judged it (its speed judge `speedCardOf`,
  // line 91 at the digest release web 0.11.7 pinned: no official and no OpenStreetMap row is null, the card not written)
  if (rows.length === 0) return null;
  // the list's further entries behind a fold, each opening one read; this part's rows with a
  // place beyond the ring are given by their number alone
  const rest = townFold(lang, town, townSizes(town).here, heldPast(town, ring.official.map((x) => String(x["id"]))));
  const size = townSizes(town);
  const unlisted = streets.more - (rest === "" ? 0 : Math.max(0, size.total - size.here));
  const more = (unlisted <= 0 ? "" : note(fill(s.moreTown, { n: unlisted }))) + rest;
  const read = streets.rows.length === 0 && rest === "" ? r : withTownRead(r, town);
  return { state: "rows", body: `<p class="pcard__note pcard__notice">${speedNoticeHtml(s.notice)}</p>` + cardList(speedItems(lang, rows, ownPageOf(official), now), fold) + speedNotesHtml(lang, official) + more + staleHtml(lang, read, now), credits: footOf(lang, { ...read, meta: withoutNotes(read.meta, isSpeedNotice) }, rows) };
}

/**
 * A further part of a town's speed-check list (`townFold`): its rows as the card writes them, their notes and credits,
 * then the next part's fold or the end of the list. Null when the read failed.
 */
export async function townSpeedStep(ask: TownMoreAsk, o: { readonly cache: ApiCache; readonly timeoutMs: number; readonly now?: () => Date }): Promise<string | null> {
  const { lang } = ask;
  const r = await readTownMore(o.cache, ask, { timeoutMs: o.timeoutMs });
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["official"])) return null;
  const now = o.now?.() ?? new Date();
  const { rows, past } = townPartRows(r, ask.held, now);
  const { here, total } = townSizes(r);
  const end = `<p class="pcard__note pager__end">${esc(fill(BLOCKS_COPY[lang].pager.listEnd, { n: total }))}</p>`;
  const next = here === 0 ? "" : townFold(lang, r, ask.from + here, heldPast(r, ask.held));
  return (rows.length === 0 ? "" : `<ul class="pcard__list">${speedItems(lang, rows, ownPageOf(rows), now).join("")}</ul>` + speedNotesHtml(lang, rows)) + (past === 0 ? "" : `<p class="pcard__note">${esc(fill(BLOCKS_COPY[lang].place.speed.moreTown, { n: past }))}</p>`) + (next === "" ? end : next);
}

/**
 * The main app's quiet block at the end of the set: what is quiet around the place (today: no DWD warning in force),
 * with the warnings' credits; written only when the weather answer holds no warning.
 */
// ---------------------------------------------------------------- the low-emission zone

/** A register key standing in for a zone's name ("DE_NW_23"): never shown as a name. */
const REGISTER_KEY = /^[A-Z]{2}_[A-Z]{2}_\d+$/u;
/** The verdicts that answer for the point; "unknown" says nothing here, since no boundary held is not that there is no zone. */
const ZONE_VERDICTS: ReadonlySet<unknown> = new Set(["inside", "transfer", "outside"]);
/** The national register's family: its rows are named by their city, never by their key. */
const NATIONAL_ZONES = "uba_umweltzonen";

/**
 * A zone row's name as today's card names it (today's site's `zoneNameOf`): the publisher's own name where it names
 * one, the word "Umweltzone" with its city where the name is a register key or lacks the city.
 */
function zoneNameOf(row: Readonly<Record<string, unknown>>): string {
  const name = str(row["name"]) ?? "";
  const city = str(row["city"]);
  if (row["sourceFamily"] === NATIONAL_ZONES || REGISTER_KEY.test(name)) return city === null ? `Umweltzone (${str(row["publisher"]) ?? ""})` : `Umweltzone ${city}`;
  if (city !== null && !name.toLowerCase().includes(city.toLowerCase())) return `Umweltzone ${city}`;
  return /umweltzone/iu.test(name) ? name : `Umweltzone ${name}`;
}

/**
 * The curated entry: its name, plaque and whether it states its zone; and, since viafrei-api 2.7.1, its own texts in the
 * answer's language (`zone`: what it covers or when it was lifted; `excludedText`: why its data is not passed on;
 * `unconfirmed` / `unconfirmedNote`: its open doubt, bare and as the platform tells it; `source`: its source's name),
 * null where the answer carries none (an entry named only by the verdict's plaque).
 */
type ZoneEntry = { readonly name: string; readonly plakette: string | null; readonly covered: boolean; readonly zone: string | null; readonly excludedText: string | null; readonly unconfirmed: string | null; readonly unconfirmedNote: string | null; readonly source: string | null };

const NO_TEXTS = { zone: null, excludedText: null, unconfirmed: null, unconfirmedNote: null, source: null } as const;

/** The curated list's entry that speaks for the point: its Gemeinde's (`zoneCity`, one the list holds), else the one the verdict's plaque names. */
function zoneEntryOf(data: Readonly<Record<string, unknown>>, plaque: Readonly<Record<string, unknown>> | null): ZoneEntry | null {
  const c = isObj(data["zoneCity"]) ? data["zoneCity"] : null;
  const name = c === null ? null : str(c["name"]);
  if (c !== null && name !== null && (c["covered"] === true || c["excluded"] === true))
    return { name, plakette: str(c["plakette"]), covered: c["excluded"] !== true, zone: str(c["zone"]), excludedText: str(c["excludedText"]), unconfirmed: str(c["unconfirmed"]), unconfirmedNote: str(c["unconfirmedNote"]), source: str(c["source"]) };
  const entry = plaque === null ? null : str(plaque["entry"]);
  if (plaque === null || entry === null || plaque["from"] !== "curated_entry") return null;
  return { name: entry, plakette: str(plaque["plakette"]), covered: plaque["covered"] === true, ...NO_TEXTS };
}

/**
 * The zone in full: "<name>: <what the zone covers> <the green plaque, or why its data is not given> (<source>; <what
 * is not confirmed>)"; null when the answer carries no description or no source (the plain sentences then speak). The
 * API writes in German and English. On another language's page a green zone's description stands in English, marked as
 * that, and the rest is the page's own; a zone that is lifted or not given is said by the plain sentences alone.
 */
function wholeZoneSentence(lang: Lang, e: ZoneEntry): string | null {
  const apiLang = apiLangOf(lang);
  const own = lang === apiLang;
  const green = e.plakette === "green" && e.excludedText === null;
  if (e.zone === null || e.source === null || (!own && !green)) return null;
  const z = BLOCKS_COPY[lang].place.zone;
  const zone = own ? esc(e.zone) : `<span lang="${apiLang}">${esc(e.zone)}</span>`;
  const rule = green ? z.plaque : e.excludedText;
  const doubt = own ? e.unconfirmedNote : z.doubt.replace(/\.$/u, "");
  const open = e.unconfirmedNote === null || doubt === null ? "" : `; ${esc(doubt)}`;
  return `${nameHtml(e.name)}: ${zone}${rule === null ? "" : ` ${esc(rule)}`} (${nameHtml(e.source)}${open})`;
}

/** `copy` filled with the entry's name (as a name) and `d`, escaped. */
const withName = (copy: string, name: string, d = ""): string => esc(fill(copy, { name: "\u0000", d })).replace("\u0000", () => nameHtml(name));

/**
 * The entry's sentence: the zone in full (`wholeZoneSentence`), else in short: a lifted zone says so and when, a zone
 * whose data may not be passed on says that, a green zone what entering takes, each with its open doubt and its source.
 * An entry without a plaque says nothing: the answer does not carry an entry's lifted day, so it cannot tell a lifted
 * zone from none, and a lifted one must never read "has no zone".
 */
function zoneEntryHtml(lang: Lang, e: ZoneEntry, liftedOn: string | null): string {
  const whole = wholeZoneSentence(lang, e);
  if (whole !== null) return whole;
  const z = BLOCKS_COPY[lang].place.zone;
  const source = e.source;
  const tail = (e.unconfirmed === null ? "" : ` ${esc(z.doubt)}`) + (source === null ? "" : ` ${esc(fill(z.source, { s: "\u0000" })).replace("\u0000", () => nameHtml(source))}`);
  if (liftedOn !== null) return withName(z.lifted, e.name, calendarDay(liftedOn, lang)) + tail;
  if (!e.covered) return withName(z.excluded, e.name) + tail;
  return e.plakette === "green" ? withName(z.green, e.name) + tail : "";
}

/** A boundary's distance: metres to 10, from a kilometre on kilometres to one decimal, in the page's notation. */
export function zoneDistance(lang: Lang, m: number): string {
  if (m < 995) return `${String(Math.max(10, Math.round(m / 10) * 10))} m`;
  return `${numberFormat(TAGS[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(m / 1000)} km`;
}

/** The published boundary's verdict at the point, or the place's centre on a place's page (today's `boundaryHtml`), its plaque where no entry follows, and its data's date. */
function zoneBoundaryHtml(lang: Lang, v: Readonly<Record<string, unknown>>, zones: readonly Readonly<Record<string, unknown>>[], where: string, plaqueHere: boolean): string {
  const z = BLOCKS_COPY[lang].place.zone;
  const rowOf = (key: unknown): Readonly<Record<string, unknown>> | undefined => zones.find((x) => x["key"] === key);
  const named = (key: unknown): string => {
    const row = rowOf(key);
    return row === undefined ? "" : zoneNameOf(row);
  };
  let verdict: string;
  if (v["kind"] === "inside") verdict = fill(z.zoneIn, { where, zone: named(v["zone"]) });
  else if (v["kind"] === "outside") verdict = fill(z.zoneOut, { where, zone: named(v["zone"]), d: zoneDistance(lang, num(v["distanceM"]) ?? 0) });
  else verdict = fill(z.zoneReleased, { where, zone: str(rowOf(v["transfer"])?.["name"]) ?? "" });
  const plaque = plaqueHere && isObj(v["plaque"]) && v["plaque"]["from"] === "national_fact" ? ` ${z.zoneGreenFact}` : "";
  const dataDate = str(v["dataDate"]);
  const readAt = instant(v["boundaryReadAt"]);
  let date = "";
  if (dataDate !== null) date = ` ${fill(z.zoneDate, { d: calendarDay(dataDate, lang) })}`;
  else if (readAt !== null) date = ` ${closedOnce(fill(z.zoneRead, { d: calendarDay(berlinDayOf(readAt), lang) }))}`;
  return esc(verdict + plaque + date);
}

/** The zone block's two sentences from the answer: the boundary's (empty when none answers) and the entry's (empty when none speaks). */
type ZoneSentences = { readonly boundary: string; readonly sentence: string; readonly entry: ZoneEntry | null };

/**
 * Which sentences the answer gives (today's `rulesHintFor`): the boundary's when its verdict answers for the point and
 * its zone is not lifted, said of the place's centre on a place's page and of the point elsewhere; the entry's when
 * the curated list holds one.
 */
function zoneSentencesOf(lang: Lang, data: Readonly<Record<string, unknown>>, at: { readonly town: string | null; readonly centre: boolean }): ZoneSentences {
  const z = BLOCKS_COPY[lang].place.zone;
  const v = isObj(data["zoneVerdict"]) ? data["zoneVerdict"] : null;
  const liftedOn = v === null ? null : str(v["liftedOn"]);
  const plaque = v !== null && isObj(v["plaque"]) ? v["plaque"] : null;
  const entry = zoneEntryOf(data, plaque);
  const where = at.centre && at.town !== null ? fill(z.whereCentre, { place: at.town }) : z.wherePoint;
  const answers = v !== null && ZONE_VERDICTS.has(v["kind"]) && liftedOn === null;
  const boundary = answers ? zoneBoundaryHtml(lang, v, arr(data["zones"]).filter(isObj), where, entry === null) : "";
  const sentence = entry === null ? "" : zoneEntryHtml(lang, entry, liftedOn);
  return { boundary, sentence, entry };
}

/** The zone block's question to an assistant, naming the place (or the entry's town), with the note on connecting one. */
function zoneAskHtml(lang: Lang, asked: string | null): string {
  if (asked === null) return "";
  const q = esc(fill(BLOCKS_COPY[lang].place.zone.ask, { place: "\u0000" })).replace("\u0000", () => nameHtml(asked));
  return `<p class="pcard__ask"><span class="pcard__asklabel">${esc(BLOCKS_COPY[lang].place.ask.label)}:</span> <q class="pcard__q">${q}</q></p>${connectNoteLineHtml(lang, "place")}`;
}

/** A sentence as a note paragraph; nothing for an empty one. */
const noteOf = (html: string): string => (html === "" ? "" : `<p class="pcard__note">${html}</p>`);

/**
 * Today's low-emission-zone block after the cards of a point (today's site's `rulesHtml`): shown when the published
 * boundary answers for the point (inside, in a released area, outside within reach; a lifted zone's boundary is not
 * shown) or the curated list's entry for the point's Gemeinde says something. Its boundary sentence, its entry's
 * sentence, the review date, the question to an assistant and the answer's credits. A read that failed shows nothing,
 * as today's. Without the point's Gemeinde (its read was late or failed) its own entry was not asked, and a town whose
 * zone data may not be passed on speaks through that entry alone: "outside the zone of <neighbour>" would then read as
 * all clear, so only a point inside a published boundary is told.
 */
export function zoneHtml(lang: Lang, r: BlockRead | null, town: string | null, centre: boolean): string {
  if (r === null || !isObj(r.data)) return "";
  if (town === null && !(isObj(r.data["zoneVerdict"]) && r.data["zoneVerdict"]["kind"] === "inside")) return "";
  const { boundary, sentence, entry } = zoneSentencesOf(lang, r.data, { town, centre });
  if (boundary === "" && sentence === "") return "";
  const z = BLOCKS_COPY[lang].place.zone;
  const reviewed = str(r.data["reviewedOn"]);
  const reviewedHtml = reviewed === null ? "" : note(fill(z.reviewed, { d: calendarDay(reviewed, lang) }));
  return (
    `<aside class="place__rules" aria-labelledby="place-rules-t"><h3 class="place__rulestitle" id="place-rules-t">${esc(z.head)}</h3>` +
    noteOf(boundary) +
    noteOf(sentence) +
    reviewedHtml +
    zoneAskHtml(lang, town ?? entry?.name ?? null) +
    `<footer class="place__rulessrc">${footOf(lang, r)}</footer></aside>`
  );
}

export function quietHtml(lang: Lang, r: BlockRead | null, now: Date): string {
  // a card is shown or quiet, never both: with the road forecast the warnings card stands and says the all-clear itself;
  // with old warnings nothing is clear, and that card says so
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["warnings"]) || r.data["warnings"].length > 0 || oldWarningsOf(r) !== null || roadForecastHtml(lang, r.data, now) !== "") return "";
  const c = BLOCKS_COPY[lang].place;
  return (
    `<div class="place__clear"><p class="place__clearlead"><span aria-hidden="true">✓</span> <strong>${esc(c.clearLead)}</strong></p>` +
    `<ul class="place__clearlist"><li><span class="pcard__icon" aria-hidden="true">⛈</span> <strong>${esc(c.title.warnings)}</strong> — ${esc(c.warnings.clear)}</li></ul>${staleHtml(lang, r, now)}` +
    `<footer class="place__clearsrc" id="pcard-warnings-sources">${footOf(lang, r)}</footer></div>`
  );
}

/** A family the place map may draw a mark of (R1, R2, R5): never OpenStreetMap's or a register the ruling keeps off the map, never a share-alike database's. */
function drawable(r: BlockRead, family: string | null): family is string {
  if (family === null || family === "" || /^osm|^tuc_|^lorry_(sevas|ivm)/u.test(family)) return false;
  return !r.meta.attribution.some((a) => a.family === family && a.shareAlike === true);
}

/** The static timetable's family: a stop's position on the map is its (CC BY 4.0); no delay colours it (R2, M6). */
const TIMETABLE_FAMILY = "delfi_static";

// ---------------------------------------------------------------- the cards of the register (`features/place/register.ts`)

/** A mark of one row on the place's map (only rows the card shows, R4; only a `drawable` family): under the row's anchor, titled with its name after the card's title. */
function rowMark(c: CardContext, card: keyof (typeof BLOCKS_COPY)["de"]["place"]["title"], kind: PlaceMapMark["kind"], k: number, name: string | null, at: Point, family: string, read: BlockRead): PlaceMapMark {
  const word = BLOCKS_COPY[c.lang].place.title[card];
  const titleHtml = name === null || name.trim() === "" ? esc(word) : `${esc(word)} · ${svgNameHtml(name)}`;
  return { kind, card, state: "neutral", at, anchor: `${card}-r${String(k)}`, titleHtml, word, family, read };
}
/** The marks of road rows a card shows (prod 0.11.7's M35), each under its row's anchor. */
const roadMarks = (card: "roads" | "motorways", rows: readonly RoadRow[], read: BlockRead | null, c: CardContext): readonly PlaceMapMark[] => (read === null ? [] : rows.flatMap((x) => roadMark(c.lang, x.s, x.anchor, card, read, c.now) ?? []));
/** The marks of a parking card's sites: never a reading the terms withhold (`termsRequired`), only a site's presence. */
function parkingMarks(id: "parking" | "lorry", r: BlockRead | null, nearby: BlockRead | null, c: CardContext): readonly PlaceMapMark[] {
  if (r === null || !Array.isArray(r.data)) return [];
  return (parkingRowsOf(id, r, nearby).shown?.rows ?? []).flatMap((x, k) => {
    const at = pointAt(x);
    const family = str(x["sourceFamily"]);
    return at === null || x["termsRequired"] === true || !drawable(r, family) ? [] : [rowMark(c, id, "parking", k, str(x["name"]), at, family, r)];
  });
}
function chargingMarks(r: BlockRead | null, c: CardContext): readonly PlaceMapMark[] {
  if (r === null || !Array.isArray(r.data)) return [];
  const kept = withinRing(withoutOwnSite(r.data.filter(isObj), c.ownCharging ?? null), PLACE_SHOWN)?.rows ?? [];
  return chargingItems(c.lang, kept, c.now).order.flatMap((x, k) => {
    const at = pointAt(x);
    const family = str(x["sourceFamily"]);
    return at === null || !drawable(r, family) ? [] : [rowMark(c, "charging", "charging", k, str(x["name"]) ?? str(x["operator"]), at, family, r)];
  });
}
function stopMarks(r: BlockRead | null, c: CardContext): readonly PlaceMapMark[] {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["stops"]) || !drawable(r, TIMETABLE_FAMILY) || !r.meta.attribution.some((a) => a.family === TIMETABLE_FAMILY)) return [];
  return r.data["stops"]
    .filter(isObj)
    .filter((x) => (num(x["distanceM"]) ?? Infinity) <= PLACE_RINGS_M.stops)
    .flatMap((x, k) => {
      const at = pointAt(x);
      return at === null ? [] : [rowMark(c, "stations", "station", k, str(x["name"]), at, TIMETABLE_FAMILY, r)];
    });
}

export const WARNINGS = placeCard({
  ...cardWords("warnings"),
  ...watchWords("warnings"),
  icon: "⛈",
  refresh: "states",
  asks: ["weather"],
  view: ({ weather }, c) => warningsCard(c.lang, weather, c.now, c.fold),
  fresh: ({ weather }, c) => ageOf(weather, c, warningsFreshHtml),
});
export const STATIONS = placeCard({
  ...cardWords("stations"),
  ...watchWords("stations"),
  icon: "🚆",
  refresh: "departures",
  asks: ["stops", "coaches", "punctKreis", "punctLand"],
  view: (reads, c) => stationsCard(c.lang, reads.stops, reads.coaches, c.now, c.stations, c.ownStation ?? null, placePunctualityOf(reads.punctKreis, reads.punctLand), c.fold, c.slug),
  fresh: ({ stops }, c) => ageOf(stops, c),
  ringM: PLACE_RINGS_M.stops,
  map: { rank: 6, marks: ({ stops }, c) => stopMarks(stops, c) },
  uncounted: true,
});

export const PARKING = placeCard({
  ...cardWords("parking"),
  icon: "🅿",
  refresh: "states",
  asks: ["parking", "nearby", "bays"],
  view: (reads, c) => parkingCard(c.lang, "parking", reads.parking, PLACE_RINGS_M.parking, c.now, reads.nearby, reads.at ?? null, reads.bays ?? null, c.fold, c.slug),
  fresh: ({ parking }, c) => ageOf(parking, c),
  ringM: PLACE_RINGS_M.parking,
  map: { rank: 3, marks: ({ parking, nearby }, c) => parkingMarks("parking", parking, nearby, c) },
});
export const LORRY = placeCard({
  ...cardWords("lorry"),
  icon: "🚛",
  refresh: "byHand",
  asks: ["lorry"],
  view: ({ lorry, at }, c) => parkingCard(c.lang, "lorry", lorry, PLACE_RINGS_M.lorry, c.now, null, at ?? null, null, c.fold),
  fresh: ({ lorry }, c) => ageOf(lorry, c),
  ringM: PLACE_RINGS_M.lorry,
  map: { rank: 4, marks: ({ lorry }, c) => parkingMarks("lorry", lorry, null, c) },
});
export const ROADS = placeCard({
  ...cardWords("roads"),
  ...watchWords("roads"),
  icon: "🚧",
  refresh: "roads",
  asks: ["roads", "cityTraffic", "roadContext"],
  // a point's rows are not its Gemeinde's: only a place's own cards link their rows to its German page
  view: (reads, c) => roadsCard(c.lang, reads.roads, cityTrafficHtml(c.lang, reads.cityTraffic, c.now) + roadContextHtml(c.lang, reads.roadContext, c.now), c.now, c.slug, reads.at ?? null, c.fold),
  fresh: ({ roads }, c) => ageOf(roads, c),
  ringM: PLACE_RINGS_M.roads,
  map: { rank: 1, marks: ({ roads, at }, c) => roadMarks("roads", roadRowsOf(roads, at ?? null)?.listed ?? [], roads, c) },
});
export const MOTORWAYS = placeCard({
  ...cardWords("motorways"),
  ...watchWords("motorways"),
  icon: "🛣",
  refresh: "roads",
  asks: ["nearby", "roads"],
  view: ({ nearby, roads }, c) => motorwaysCard(c.lang, nearby, c.now, roads, c.slug, c.fold),
  fresh: ({ nearby }, c) => ageOf(nearby, c),
  map: { rank: 2, marks: ({ roads, at }, c) => roadMarks("motorways", roadRowsOf(roads, at ?? null)?.motorways ?? [], roads, c) },
});
export const CHARGING = placeCard({
  ...cardWords("charging"),
  ...watchWords("charging"),
  icon: "🔌",
  refresh: "states",
  asks: ["charging"],
  view: ({ charging }, c) => chargingCard(c.lang, charging, c.now, c.ownCharging ?? null, c.chargingFilter, c.fold),
  fresh: ({ charging }, c) => ageOf(charging, c),
  ringM: PLACE_RINGS_M.charging,
  map: { rank: 5, marks: ({ charging }, c) => chargingMarks(charging, c) },
});

export const SPEED = placeCard({
  ...cardWords("speed"),
  icon: "📷",
  refresh: "byHand",
  unpaged: true,
  asks: ["speed", "speedTown"],
  view: ({ speed, speedTown }, c) => speedCard(c.lang, speed, speedTown, c.now, c.fold),
  fresh: ({ speed }, c) => ageOf(speed, c),
  ringM: PLACE_RINGS_M.speed,
  unringed: (reads, c) => listsStreets(reads, c.now),
  wideInThree: true,
});
