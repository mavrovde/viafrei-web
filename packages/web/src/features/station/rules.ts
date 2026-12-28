/** How far and how many: what a station page asks for and shows. It imports no card: they are built from it while they load. */
import { SETTINGS } from "../../lib/settings.js";

/** The board's rows asked (`WEB_STATION_BOARD_ROWS`): the API's most, the hour's window whole, so its fold holds every row it counts. */
export const STATION_BOARD_ROWS = SETTINGS.stationBoardRows;
/** The most rows each list asks: the board's setting, and the lifts. */
export const STATION_LIMITS = { board: STATION_BOARD_ROWS, lifts: 50 } as const;
/** The board's rows shown before its fold (#1175; prod 0.11.7's digest `BOARD_SHOWN`). */
export const BOARD_SHOWN = 10;

/**
 * Today's live cards' rings around the station's point (the main app's station reads): the stops within a walk (400 m,
 * U-Bahn, tram and bus, at most eight, each with three departures shown), the road messages in two rings (300 m, then
 * to 600 m), the parking and the charging within 500 m.
 */
export const STATION_NEARBY = { stopsM: 400, modes: ["subway", "tram", "bus"], stops: 8, shown: 3, roadsInM: 300, roadsOutM: 600, roads: 20 } as const;

/**
 * How many departures a stop's own view lists (the API's `per_stop` ceiling), the window it reads, minutes, and how far
 * from the station it looks: the walk, and a metre for the point's rounding. The API's stop catalogue measures the walk
 * from the station's exact point; this read has the point of the page's answer, rounded there and again to five
 * decimals, which moves it by less than a metre. Without that metre a stop listed at the end of the walk had no page.
 */
export const STOP_VIEW = { perStop: 15, durationMin: 60, radiusM: STATION_NEARBY.stopsM + 1 } as const;
export const STATION_PARKING_CHARGING_M = 500;
/**
 * How many parking sites the station page asks for in its ring (`WEB_STATION_PARKING_ROWS`, the API's most), so the
 * card lists every one (review of #200: no card lists fewer than exist).
 */
export const STATION_PARKING_LIMIT = SETTINGS.stationParkingRows;
/** The charging sites one read asks within that ring: the API's most, so the filter bar counts the whole circle. */
export const STATION_CHARGING_CIRCLE = 100;
/** The rows each half shows open, nearest first (today's `CARD_ROWS`, the place cards' own); the rest sit in its fold. */
export const STATION_AROUND_ROWS = 3;

/** The places around a station: a walk from the entrance (the main app's `STATION_AROUND_M`), at most so many a kind. */
export const STATION_AROUND_M = 300;
/** The stations near one (the main app's neighbour statement): within 25 km, at most five, the station itself left out. */
export const STATION_NEAR_M = SETTINGS.stationNearM;
export const STATION_NEIGHBOURS = SETTINGS.stationNeighbours;
