/** The stops around a station as `listStopBoards` answers them: which are listed, in what order and under which address. */
import { arr, isObj, num, str } from "../../shared/json.js";
import { type ForeignText, type MessageTranslation, translationOf } from "../../shared/translation.js";
import type { Lang } from "../../site/pages.js";
import { stationPath } from "../../site/stations.js";
import type { Row } from "./card-parts.js";
import { STATION_NEARBY } from "./rules.js";

/** The letters the stops are named with, nearest first (today's map and list). */
const STOP_LETTERS = "ABCDEFGH";

/** A stop view's key: the id of its stop place with the colons folded (`de-05315-11211`); the stop view reads nothing for any other shape. */
export const STOP_KEY = /^[a-z]{2}-\d{5}-[A-Za-z0-9_.-]{1,60}$/u;
/**
 * The key a stop's page has: the first of its `pageKeys`, the stop's own. The others are of the stop places folded into
 * it, whose addresses lead to this one. A stop without a key is listed, never linked.
 */
const pageKeyOf = (x: Row): string | null => {
  const own = str(arr(x["pageKeys"])[0]);
  return own !== null && STOP_KEY.test(own) ? own : null;
};
/** Whether a board states a page key, but one of no shape an address can have (`STOP_KEY`); a board without the field states none. */
export function hasOddPageKey(x: Row): boolean {
  const own = str(arr(x["pageKeys"])[0]);
  return own !== null && !STOP_KEY.test(own);
}
/** A stop's address under a station (`/<lang>/station/<slug>/stop/<key>`). */
export const stationStopPath = (lang: Lang, slug: string, key: string): `/${string}` => `${stationPath(lang, slug)}/stop/${key}`;

/** A line calling at a stop (`StopBoard.lines`) and one alert naming it (`StopBoard.alerts`, the publisher's German headline). */
type StopLine = { readonly line: string; readonly mode: string };
export type StopAlert = { readonly header: string; readonly until: Date | null; readonly translation: MessageTranslation | null };
export type Stop = {
  readonly name: string;
  /** Its page's key (`pageKeyOf`). */
  readonly key: string | null;
  readonly metres: number;
  readonly point: { readonly lat: number; readonly lon: number } | null;
  readonly raw: readonly Readonly<Record<string, unknown>>[];
  readonly lines: readonly StopLine[];
  readonly alerts: readonly StopAlert[];
};
/** A stop of a station's list, lettered as on its map. */
export type NearbyStop = Stop & { readonly letter: string };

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
/** A stop's view on the station's address; null without a slug or a key. */
export const stopHref = (lang: Lang, slug: string | null, x: Stop): string | null => (slug === null || x.key === null ? null : stationStopPath(lang, slug, x.key));
/** A row's point (`location`); null when it states none. */
function rowPoint(v: unknown): { readonly lat: number; readonly lon: number } | null {
  if (!isObj(v)) return null;
  const lat = num(v["lat"]);
  const lon = num(v["lon"]);
  return lat === null || lon === null ? null : { lat, lon };
}

/** One stop board as a stop; null for one without a name or a distance. */
export function stopOf(x: Row): Stop | null {
  const name = str(x["name"]);
  const metres = num(x["distanceM"]);
  if (name === null || metres === null) return null;
  return { name, key: pageKeyOf(x), metres, point: rowPoint(x["location"]), raw: arr(x["departures"]).filter(isObj), lines: stopLinesOf(x["lines"]), alerts: stopAlertsOf(x["alerts"]) };
}

/** The boards of a stop boards answer; null when it is not one. */
export const boardsOf = (data: unknown): readonly Row[] | null => (isObj(data) && Array.isArray(data["stops"]) ? data["stops"].filter(isObj) : null);

/** Whether a stop is the station of the page `slug`, as the API says it (`StopBoard.slug`). */
export const isStation = (x: Row, slug: string): boolean => str(x["slug"]) === slug;

/** The station a list is around: its page's slug, and the national code of the stop its own board reads. */
type OwnStop = { readonly slug: string | null; readonly code: string | null };
const isOwnStop = (x: Row, own: OwnStop): boolean => (own.slug !== null && isStation(x, own.slug)) || (own.code !== null && pageKeyOf(x) === own.code.replaceAll(":", "-"));

/** The stops of the stop boards within the walk, the station's own left out, nearest first, lettered. The API lists a stop once, all its platforms in it. */
export function nearbyStopsOf(data: unknown, own: OwnStop): readonly NearbyStop[] | null {
  const boards = boardsOf(data);
  if (boards === null) return null;
  return boards
    .flatMap((x) => (isOwnStop(x, own) ? [] : (stopOf(x) ?? [])))
    .filter((x) => x.metres <= STATION_NEARBY.stopsM)
    .sort((a, b) => a.metres - b.metres)
    .slice(0, STATION_NEARBY.stops)
    .map((x, i) => ({ ...x, letter: STOP_LETTERS[i] ?? "" }));
}

/** Whom the shown stops owe their credit: the families of the departures shown (`per` a stop). An alert names none of its own: with one shown, every source of the answer is credited (no family named, `footOf`). */
export const stopFamilies = (stops: readonly Stop[], per = Infinity): readonly unknown[] =>
  stops.some((x) => x.alerts.length > 0) ? [] : stops.flatMap((x) => x.raw.slice(0, per).flatMap((y) => [y["sourceFamily"], y["realtimeSource"]]));
