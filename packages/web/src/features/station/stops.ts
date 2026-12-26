/** The stops around a station as `listStopBoards` answers them: which are listed, in what order and under which address. */
import { arr, isObj, num, str } from "../../shared/json.js";
import { type ForeignText, type MessageTranslation, translationOf } from "../../shared/translation.js";
import type { Lang } from "../../site/pages.js";
import { stationPath } from "../../site/stations.js";
import type { Row } from "./card-parts.js";
import { STATION_NEARBY } from "./rules.js";

/** The letters the stops are named with, nearest first (today's map and list). */
const STOP_LETTERS = "ABCDEFGH";

/**
 * A stop's family (the stop place, `de:05315:11211` of `de:05315:11211:1:11`): the station's own is left out, its key names its view.
 * Only a family whose folded key is one `STOP_KEY` accepts: a stop place of other characters, or longer, gets no family
 * (listed, never linked), so the card never links a view that answers 404; a blank after the stop place ends it.
 */
export const familyOf = (stopId: string | null): string | null => (stopId === null ? null : (/^[a-z]{2}:\d{5}:[A-Za-z0-9_.-]{1,60}(?=$|[:\s])/u.exec(stopId)?.[0] ?? null));
/** A stop view's key: a family (`familyOf`) with its colons folded; the stop view reads nothing for any other shape. */
export const STOP_KEY = /^[a-z]{2}-\d{5}-[A-Za-z0-9_.-]{1,60}$/u;
/** A stop's view on the station's address (`/<lang>/station/<slug>/stop/<key>`, the key its family with the colons folded). */
const stopViewPath = (lang: Lang, slug: string, family: string): string => `${stationPath(lang, slug)}/stop/${family.replaceAll(":", "-")}`;

/** A line calling at a stop (`StopBoard.lines`) and one alert naming it (`StopBoard.alerts`, the publisher's German headline). */
type StopLine = { readonly line: string; readonly mode: string };
export type StopAlert = { readonly header: string; readonly until: Date | null; readonly translation: MessageTranslation | null };
export type NearbyStop = {
  readonly letter: string;
  readonly name: string;
  readonly family: string | null;
  readonly metres: number;
  readonly point: { readonly lat: number; readonly lon: number } | null;
  readonly raw: readonly Readonly<Record<string, unknown>>[];
  readonly lines: readonly StopLine[];
  readonly alerts: readonly StopAlert[];
};

/** The stop's lines, in the API's order; a row without its line or mode is left out. */
const stopLinesOf = (v: unknown): readonly StopLine[] =>
  arr(v)
    .filter(isObj)
    .flatMap((x) => {
      const line = str(x["line"]);
      const mode = str(x["mode"]);
      return line === null || mode === null ? [] : [{ line, mode }];
    });
/** The alerts naming the stop; one without its headline is left out, an end that is no instant is open-ended. */
const stopAlertsOf = (v: unknown): readonly StopAlert[] =>
  arr(v)
    .filter(isObj)
    .flatMap((x) => {
      const header = str(x["header"]);
      const until = Date.parse(str(x["until"]) ?? "");
      return header === null ? [] : [{ header, translation: translationOf(x["headerTranslation"]), until: Number.isNaN(until) ? null : new Date(until) }];
    });
/** An alert's headline as a text to translate. */
export const headlineOf = (a: StopAlert): ForeignText => ({ original: a.header, translation: a.translation });
/** A stop's view on the station's address; null without a slug or a family. */
export const stopHref = (lang: Lang, slug: string | null, x: NearbyStop): string | null => (slug === null || x.family === null ? null : stopViewPath(lang, slug, x.family));
/** A row's point (`location`); null when it states none. */
function rowPoint(v: unknown): { readonly lat: number; readonly lon: number } | null {
  if (!isObj(v)) return null;
  const lat = num(v["lat"]);
  const lon = num(v["lon"]);
  return lat === null || lon === null ? null : { lat, lon };
}
type OwnStop = { readonly slug: string | null; readonly family: string | null };

/** Whether a stop is the station's own: its page, or its family. */
const isOwnStop = (x: Row, family: string | null, own: OwnStop): boolean => (own.slug !== null && str(x["slug"]) === own.slug) || (family !== null && family === own.family);

/** One stop board as a stop of the list, when it is named, within the walk, not the station's own and the first of its family. */
function nearbyStopOf(x: Row, own: OwnStop, seen: Set<string>): Omit<NearbyStop, "letter">[] {
  const name = str(x["name"]);
  const metres = num(x["distanceM"]);
  const family = familyOf(str(x["stopId"]));
  if (name === null || metres === null || metres > STATION_NEARBY.stopsM || isOwnStop(x, family, own)) return [];
  if (family !== null) {
    if (seen.has(family)) return [];
    seen.add(family);
  }
  return [{ name, family, metres, point: rowPoint(x["location"]), raw: arr(x["departures"]).filter(isObj), lines: stopLinesOf(x["lines"]), alerts: stopAlertsOf(x["alerts"]) }];
}

/** The stops of the stop boards within the walk, the station's own left out (its family, or its page), nearest first, one per family, lettered. */
export function nearbyStopsOf(data: unknown, own: OwnStop): readonly NearbyStop[] | null {
  if (!isObj(data) || !Array.isArray(data["stops"])) return null;
  const seen = new Set<string>();
  return data["stops"]
    .filter(isObj)
    .flatMap((x) => nearbyStopOf(x, own, seen))
    .sort((a, b) => a.metres - b.metres)
    .slice(0, STATION_NEARBY.stops)
    .map((x, i) => ({ ...x, letter: STOP_LETTERS[i] ?? "" }));
}

/** Whom the shown stops owe their credit: the families of the departures shown (`per` a stop). An alert names none of its own: with one shown, every source of the answer is credited (no family named, `footOf`). */
export const stopFamilies = (stops: readonly NearbyStop[], per = Infinity): readonly unknown[] =>
  stops.some((x) => x.alerts.length > 0) ? [] : stops.flatMap((x) => x.raw.slice(0, per).flatMap((y) => [y["sourceFamily"], y["realtimeSource"]]));
