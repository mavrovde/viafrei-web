/** One stop of the list around a station: its walk, its lines, its alerts and its next departures. */
import { esc } from "@viafrei/design";
import { berlinWhen } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { mapPart } from "../../blocks/map-app.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { showsOriginal } from "../../i18n/original.js";
import { pagedRows } from "../../lib/card-rows.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { alertWords, cutHeadline } from "./alerts.js";
import { noteP } from "./card-parts.js";
import { departuresOf } from "./departures.js";
import { departuresTable } from "./departures-table.js";
import { lineBadge } from "./line-badge.js";
import { STATION_NEARBY } from "./rules.js";
import { headlineOf, type NearbyStop, type StopAlert, stopHref } from "./stops.js";
import { TRAVEL_MODES, type TravelMode } from "./travel-mode.js";

/** "350 m · 5 Min. zu Fuß": the distance, then the walk (the main app's `walkText`). */
export const walkText = (lang: Lang, m: number): string => `${distanceText(lang, m)} · ${fill(BLOCKS_COPY[lang].place.stations.walk, { w: Math.max(1, Math.ceil(m / 80)) })}`;

/** A stop's lines as badges (today's `lineBadges`): each line's mode from a departure of it, else the mode the API gives when the board knows it, else a bus. */
export function lineBadgesHtml(x: NearbyStop): string {
  const byLine = new Map<string, TravelMode>();
  for (const d of departuresOf(x.raw)) if (d.line !== null && !byLine.has(d.line.trim())) byLine.set(d.line.trim(), d.travel);
  const known = (m: string): m is TravelMode => (TRAVEL_MODES as readonly string[]).includes(m);
  return x.lines.map((l) => lineBadge(l.line, byLine.get(l.line.trim()) ?? (known(l.mode) ? l.mode : "bus"))).join(" ");
}

/** The alerts naming one stop (today's `stopAlertsHtml`): the publisher's headline on the German page, elsewhere the word "Störung" with its translation, and until when. */
export function stopAlertsHtml(lang: Lang, x: NearbyStop, now: Date): string {
  if (x.alerts.length === 0) return "";
  const p = BLOCKS_COPY[lang].state.alert;
  const item = (a: StopAlert): string => {
    const head = showsOriginal(lang) ? `<span class="pcard__official" lang="de">${esc(cutHeadline(a.header))}</span>` : alertWords(lang, headlineOf(a));
    const until = a.until === null ? "" : ` · ${esc(fill(p.alertUntil, { t: berlinWhen(lang, a.until, now) }))}`;
    return `<li><span class="stpage__sym" aria-hidden="true">⚠️</span>${head}${until}</li>`;
  };
  return pagedRows(lang, x.alerts.map(item), `<ul class="stpage__list stlive__alerts stlive__stopalerts" aria-label="${esc(BLOCKS_COPY[lang].station.nearby.alerts)}">`);
}

/** One stop of the list: its letter, its name (linking its view), the walk and its lines, its own alerts, its next departures, the link to all of them. */
export function nearbyStopHtml(lang: Lang, slug: string | null, x: NearbyStop, now: Date): string {
  const k = BLOCKS_COPY[lang].station.nearby;
  const deps = departuresOf(x.raw);
  const shown = deps.slice(0, STATION_NEARBY.shown);
  const href = stopHref(lang, slug, x);
  const name = href === null ? nameHtml(x.name) : `<a href="${esc(href)}" translate="no">${esc(x.name)}</a>`;
  const stopId = x.family === null ? "" : ` id="stop-${esc(x.family.replaceAll(":", "-"))}"`;
  const linesPart = x.lines.length === 0 ? "" : ` · ${lineBadgesHtml(x)}`;
  const mapHtml = x.point === null ? "" : mapPart(lang, x.point.lat, x.point.lon);
  return (
    `<li class="stlive__stop"${stopId}>` +
    `<h3 class="stlive__subhead"><span class="stlive__letter" aria-hidden="true">${esc(x.letter)}</span> ${name}</h3>` +
    `<p class="stlive__stopmeta">${esc(walkText(lang, x.metres))}${linesPart}${mapHtml}</p>` +
    stopAlertsHtml(lang, x, now) +
    (shown.length === 0 ? noteP(k.noDepartures) : departuresTable(lang, shown, now)) +
    (deps.length > shown.length && href !== null ? `<p class="stlive__all"><a href="${esc(href)}">${esc(k.all)}</a></p>` : "") +
    `</li>`
  );
}
