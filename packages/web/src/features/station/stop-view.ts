/** The view of one stop around a station, on an address of its own. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import type { Lang } from "../../site/pages.js";
import { stationPath } from "../../site/stations.js";
import { alertNotes } from "./alerts.js";
import { footOf } from "./card-parts.js";
import { departuresOf } from "./departures.js";
import { departuresTable } from "./departures-table.js";
import { lineBadgesHtml, stopAlertsHtml, walkText } from "./stop-rows.js";
import { headlineOf, nearbyStopsOf, stopHref } from "./stops.js";

/**
 * A stop's own view (`/<lang>/station/<slug>/stop/<key>`, row #27 of the move off the digest; today's
 * `renderStationStop`): the way back to the station's "nearby" card, the stop's walk from the station, its lines, its
 * alerts and every departure the stop board lists in the window, the board's credits. Null when the key names no stop
 * of the station's walk (the page answers 404).
 */
export function stopViewHtml(lang: Lang, station: { readonly slug: string; readonly name: string; readonly family: string | null }, stops: BlockRead, key: string, now: Date): { readonly html: string; readonly stop: string } | null {
  const list = nearbyStopsOf(stops.data, { slug: station.slug, family: station.family });
  const s = list?.find((x) => x.family !== null && x.family.replaceAll(":", "-") === key);
  if (s === undefined) return null;
  const k = BLOCKS_COPY[lang].station.nearby;
  const back = `${stationPath(lang, station.slug)}#pcard-station-nearby`;
  const deps = departuresOf(s.raw);
  const board = deps.length === 0 ? `<p class="stpage__note">${esc(k.noDepartures)}</p>` : departuresTable(lang, deps, now);
  const german = alertNotes(lang, s.alerts.map(headlineOf), stopHref("de", station.slug, s), k.alerts);
  const alerts = s.alerts.length === 0 ? "" : `<h2 class="stpage__h3">${esc(k.alerts)}</h2>${stopAlertsHtml(lang, s, now)}${german}`;
  const MARK = "\u0000";
  const lead = esc(fill(k.stopLead, { d: walkText(lang, s.metres), name: MARK })).split(MARK).join(`<span translate="no">${esc(station.name)}</span>`);
  const backText = esc(fill(k.back, { name: MARK })).split(MARK).join(`<span translate="no">${esc(station.name)}</span>`);
  // an alert names no family of its own: shown, every source of the answer is credited
  const foot = footOf(lang, stops, s.alerts.length > 0 ? [] : s.raw.flatMap((y) => [y["sourceFamily"], y["realtimeSource"]]));
  const html =
    `<section class="stlive stlive--stop" id="station-stop">` +
    `<p class="stlive__back"><a href="${esc(back)}" rel="up">← ${backText}</a></p>` +
    `<p class="stpage__lead"><span class="stlive__letter" aria-hidden="true">${esc(s.letter)}</span> ${lead}</p>` +
    (s.lines.length === 0 ? "" : `<p class="stlive__stopmeta">${lineBadgesHtml(s)}</p>`) +
    alerts +
    board +
    (foot === "" ? "" : `<footer class="pcard__foot">${foot}</footer>`) +
    `</section>`;
  return { html, stop: s.name };
}
