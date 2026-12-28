/** The view of one stop around a station, on an address of its own. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { stationPath } from "../../site/stations.js";
import { alertNotes } from "./alerts.js";
import { footOf } from "./card-parts.js";
import { departuresOf } from "./departures.js";
import { departuresTable } from "./departures-table.js";
import { lineBadgesHtml, stopAlertsHtml, walkText } from "./stop-rows.js";
import { headlineOf, type Stop, stopFamilies, stopHref } from "./stops.js";

/**
 * A stop's own view (`/<lang>/station/<slug>/stop/<key>`, row #27 of the move off the digest; today's
 * `renderStationStop`): the way back to the station's "nearby" card, the stop's walk from the station, its lines, its
 * alerts and every departure the stop board lists in the window, the board's credits. `stops` is the answer the stop `s`
 * is of. It has no letter of the station's map: the read of one stop does not say where in the list it stands.
 */
export function stopViewHtml(lang: Lang, station: { readonly slug: string; readonly name: string }, stops: BlockRead, s: Stop, now: Date): string {
  const k = BLOCKS_COPY[lang].station.nearby;
  const back = `${stationPath(lang, station.slug)}#pcard-station-nearby`;
  const deps = departuresOf(s.raw);
  const board = deps.length === 0 ? `<p class="stpage__note">${esc(k.noDepartures)}</p>` : departuresTable(lang, deps, now);
  const german = alertNotes(lang, s.alerts.map(headlineOf), stopHref("de", station.slug, s), k.alerts);
  const alerts = s.alerts.length === 0 ? "" : `<h2 class="stpage__h3">${esc(k.alerts)}</h2>${stopAlertsHtml(lang, s, now)}${german}`;
  const name = nameHtml(station.name);
  const lead = fillHtml(k.stopLead, { d: esc(walkText(lang, s.metres)), name });
  const backText = fillHtml(k.back, { name });
  const foot = footOf(lang, stops, stopFamilies([s]));
  return (
    `<section class="stlive stlive--stop" id="station-stop">` +
    `<p class="stlive__back"><a href="${esc(back)}" rel="up">← ${backText}</a></p>` +
    `<p class="stpage__lead">${lead}</p>` +
    (s.lines.length === 0 ? "" : `<p class="stlive__stopmeta">${lineBadgesHtml(s)}</p>`) +
    alerts +
    board +
    (foot === "" ? "" : `<footer class="pcard__foot">${foot}</footer>`) +
    `</section>`
  );
}
