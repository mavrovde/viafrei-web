/**
 * One town of the world, Bonn, whose place page carries the surroundings blocks (viafrei-web#306, #307, #308, #309): its
 * bundled cards hold the city's measured traffic, the road context and the coaches as the API's own examples answer them
 * (`test/fixtures/api-city-examples.json`, recorded over made-up rows), and its park-and-ride sites the publisher's
 * forecast, for which no example is recorded (made up here, in the contract's shape). No other place, and no other page,
 * is given any of them: every other bundle is the API's of today, which does not offer these cards.
 *
 * The examples lie at one point and one instant: their points move with the town's, their instants with the read, by
 * whole quarter hours (a count's interval stays one, and two reads within a quarter hour are the same answer).
 * The page's clock is the newest answer it reads, and the world's other cards were recorded on one day: the examples are
 * answered no earlier than those, or a gate whose own clock stands before that day (the visual gate's) would be shown
 * departures that have left.
 * `mode` "fail": the three cards could not be read (their 503 inside the bundle's 200).
 */
import EXAMPLES from "../test/fixtures/api-city-examples.json" with { type: "json" };
import { CITY_TOWN } from "./api-world-places.js";

export type CityMode = "answer" | "fail";
type Obj = Record<string, unknown>;
type Envelope = { data?: unknown; meta?: Obj };
type Card = { readonly status: number; readonly answer: unknown };

export const CITY_SLUG = CITY_TOWN.slug;
/** What the town's page shows of the four: each block's head and how many rows its example holds, and a forecast on each park-and-ride row. */
export const CITY_BLOCKS = [
  { card: "roads", id: "pcard-city-traffic", rows: 2 },
  { card: "roads", id: "pcard-city-counts", rows: 1 },
  { card: "roads", id: "pcard-context-detour", rows: 1 },
  { card: "roads", id: "pcard-context-winter_service", rows: 2 },
  { card: "roads", id: "pcard-context-cameras", rows: 1 },
  { card: "stations", id: "pcard-coaches", rows: 3 },
] as const;
export const CITY_FORECAST = "#pcard-parking li [data-forecast]";
/** The rows of a block, by the head its list is named by. */
export const cityRows = (b: { readonly card: string; readonly id: string }): string => `#pcard-${b.card} ul[aria-labelledby="${b.id}"] > li`;
const QUARTER_MS = 900_000;
const DAY_MS = 86_400_000;
/** The point the examples were asked at. */
const EXAMPLE_AT = EXAMPLES.listCityTraffic.data.location;
export const FORECAST_FAMILY = "parking_forecast_example";
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** An instant on Berlin's clock with its offset, as the API writes a local time. */
function berlinIso(ms: number): string {
  const wall = new Date(ms).toLocaleString("sv-SE", { timeZone: "Europe/Berlin" }).replace(" ", "T");
  const hours = Math.round((Date.parse(`${wall}Z`) - ms) / 3_600_000);
  return `${wall}+0${String(hours)}:00`;
}
const berlinClock = (ms: number): string => berlinIso(ms).slice(11, 16);

/** The example's value moved by `ms` in time and to the town in space. */
function moved(v: unknown, ms: number): unknown {
  if (typeof v === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/u.test(v)) return new Date(Date.parse(v) + Math.round(ms / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/u.test(v)) return v;
    return v.endsWith("Z") ? new Date(Date.parse(v) + ms).toISOString() : berlinIso(Date.parse(v) + ms);
  }
  if (Array.isArray(v)) return v.map((x) => moved(x, ms));
  if (!isObj(v)) return v;
  if (typeof v["lat"] === "number" && typeof v["lon"] === "number") return { ...v, lat: Number((v["lat"] - EXAMPLE_AT.lat + CITY_TOWN.at.lat).toFixed(5)), lon: Number((v["lon"] - EXAMPLE_AT.lon + CITY_TOWN.at.lon).toFixed(5)) };
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, moved(x, ms)]));
}

/** An example as the API answers it at `now`. */
function exampleAt(e: { readonly meta: { readonly generatedAt: string } }, now: number): Card {
  const ms = Math.floor((now - Date.parse(e.meta.generatedAt)) / QUARTER_MS) * QUARTER_MS;
  const answer = moved(e, ms) as { data: { counts?: Obj[] } };
  // the usual count is the one of the interval counted: its clock is that interval's
  for (const c of answer.data.counts ?? [])
    if (isObj(c["usual"])) c["usual"] = { ...c["usual"], fromTime: berlinClock(Date.parse(String(c["countedFrom"]))), toTime: berlinClock(Date.parse(String(c["countedTo"]))) };
  return { status: 200, answer };
}

/** The forecast of a park-and-ride site from the hour of `now` on: partly occupied for two hours, then full. */
export function forecastAt(now: number): Obj {
  const hour = Number(berlinClock(now).slice(0, 2));
  const clock = (h: number): string => `${String(h % 24).padStart(2, "0")}:00`;
  const band = (k: number, cls: string): Obj => ({ class: cls, fromTime: clock(hour + k), toTime: clock(hour + k + 1) });
  return { class: "yellow", dayType: "weekday", bands: [band(0, "yellow"), band(1, "yellow"), band(2, "red")], validFrom: "2026-09-01", sourceFamily: FORECAST_FAMILY };
}
const FORECAST_CREDIT = {
  family: FORECAST_FAMILY, domain: "parking", publisher: "Beispielherausgeber", text: "Parkprognose: Beispielherausgeber", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
  shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: "https://example.org/parkprognose",
};

/** The parking card with a forecast on each park-and-ride site, the first of them also with a measured count. */
function withForecast(card: unknown, now: number): unknown {
  const answer = isObj(card) && isObj(card["answer"]) ? (card["answer"] as Envelope) : null;
  if (!isObj(card) || card["status"] !== 200 || answer === null || !Array.isArray(answer.data)) return card;
  let measured = false;
  const data = (answer.data as Obj[]).map((x) => {
    if (x["kind"] !== "park_and_ride") return x;
    const at = new Date(Math.floor(now / QUARTER_MS) * QUARTER_MS).toISOString();
    const occupancy = measured ? x["occupancy"] : { free: 12, total: 100, percent: 88, state: "free", observedAt: at };
    measured = true;
    return { ...x, occupancy, forecast: forecastAt(now) };
  });
  const attribution = [...((answer.meta?.["attribution"] ?? []) as readonly unknown[]), FORECAST_CREDIT];
  return { ...card, answer: { ...answer, data, meta: { ...answer.meta, attribution } } };
}

const FAILED: Card = { status: 503, answer: { type: "about:blank", title: "unavailable", status: 503 } };

/** The page's clock over this bundle: the newest of its answers, or `clock` where that is later. */
function pageClock(cards: Obj, clock: number): number {
  const made = Object.values(cards).flatMap((c) => {
    const meta = isObj(c) && isObj(c["answer"]) ? (c["answer"] as Envelope).meta : undefined;
    const at = Date.parse(String(meta?.["generatedAt"]));
    return Number.isFinite(at) ? [at] : [];
  });
  return Math.max(clock, ...made);
}

/** The bundle as it is, or the town's with its surroundings blocks. */
export function withCityCards(body: Envelope, path: string, q: URLSearchParams, mode: CityMode, clock: number = Date.now()): Envelope {
  if (path !== "/v1/place-cards" || q.get("place") !== CITY_SLUG || !isObj(body.data)) return body;
  if (mode === "fail") return { ...body, data: { ...body.data, cityTraffic: FAILED, roadContext: FAILED, coaches: FAILED } };
  const now = pageClock(body.data, clock);
  return {
    ...body,
    data: { ...body.data, parking: withForecast(body.data["parking"], now), cityTraffic: exampleAt(EXAMPLES.listCityTraffic, now), roadContext: exampleAt(EXAMPLES.listRoadContext, now), coaches: exampleAt(EXAMPLES.listCoachDepartures, now) },
  };
}
