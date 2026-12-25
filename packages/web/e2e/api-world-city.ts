/**
 * One town of the world, Bonn, whose place page carries the surroundings blocks (viafrei-web#306, #307, #308, #309): its
 * bundled cards hold the city's measured traffic, the road context and the coaches as the API's own examples answer them
 * (`test/fixtures/api-city-examples.json`, recorded over made-up rows), and its park-and-ride sites the publisher's
 * forecast, for which no example is recorded (made up here, in the contract's shape); so are a loading bay with its rule,
 * an on-street bay with two rules and a coach place with a long remark. No other place, and no other page,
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
  { card: "roads", id: "pcard-context-loading_zone", rows: 1 },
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

/** A point of the town `metres` north of its middle, and how far that is. */
const northOf = (metres: number): Obj => ({ location: { lat: Number((CITY_TOWN.at.lat + metres / 111_320).toFixed(5)), lon: CITY_TOWN.at.lon }, distanceM: metres });
/** The loading bay's rule, in its publisher's German. */
export const LOADING_RULE = "werktags 8-14 h";
/** The coach place's remark: fees, hours and the longest stay, longer than a phone's line. */
export const COACH_REMARK = "Gebühr 5 € je Stunde, werktags 8-18 h, höchstens 3 Stunden; Ein- und Ausstieg nur an der Haltestelle nebenan";
const BAYS_FAMILY = "parking_bays_example";
const BAYS_CREDIT = {
  family: BAYS_FAMILY, domain: "parking", publisher: "Beispielstadt", text: "Parkstände und Busplätze: Beispielstadt", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
  shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: "https://example.org/parkstaende",
};

/** The coach place and the on-street bays of the parking answer: a ticket by day, a stopping ban in the morning. */
function bayRows(now: number): readonly Obj[] {
  const readAt = new Date(Math.floor(now / QUARTER_MS) * QUARTER_MS).toISOString();
  const row = { sourceFamily: BAYS_FAMILY, kindName: null, kindNameLanguage: null, ref: null, detail: null, publishedSeenAt: readAt, lastReadAt: readAt, providerUpdatedAt: null, kindVariants: null };
  return [
    { ...row, kind: "coach_parking", id: "ex-c1", variant: "parking", name: "Beispielplatz", detail: COACH_REMARK, facts: { coaches: 4 }, ...northOf(400), kindTotal: 1, partsInside: 1 },
    { ...row, kind: "street_parking", id: "ex-s1", variant: "ticket", name: "Marktstraße", facts: { when_1: "16:9_18", rule_2: "no_stopping", when_2: "15:6_9", max_minutes: 120, vehicles: "cars" }, ...northOf(120), kindTotal: 6, partsInside: 6 },
  ];
}

/** The road context's example with a loading bay before its cameras, credited as the example's other rows. */
function withLoadingBay(card: Card): Card {
  const answer = card.answer as { readonly data: { readonly kinds: readonly { readonly items: readonly Obj[] }[] } };
  const item = { ...answer.data.kinds[0]!.items[0], id: "ex-l1", variant: "load_deliver", name: "Hafenweg", detail: LOADING_RULE, detourState: null, validFrom: null, validTo: null, facts: {}, ...northOf(180) };
  const bays = { kind: "loading_zone", name: null, nameLanguage: null, radiusM: 500, total: 1, variants: { load_deliver: 1 }, items: [item] };
  return { ...card, answer: { ...answer, data: { ...answer.data, kinds: [...answer.data.kinds, bays] } } };
}

/** The parking card with a forecast on each park-and-ride site, the first of them also with a measured count, and the bays. */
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
  const attribution = [...((answer.meta?.["attribution"] ?? []) as readonly unknown[]), FORECAST_CREDIT, BAYS_CREDIT];
  const around = { osmCarParks: null, osmDataAsOf: null, ...(isObj(answer.meta?.["around"]) ? answer.meta["around"] : {}), roadContext: bayRows(now) };
  return { ...card, answer: { ...answer, data, meta: { ...answer.meta, attribution, around } } };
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
    data: { ...body.data, parking: withForecast(body.data["parking"], now), cityTraffic: exampleAt(EXAMPLES.listCityTraffic, now), roadContext: withLoadingBay(exampleAt(EXAMPLES.listRoadContext, now)), coaches: exampleAt(EXAMPLES.listCoachDepartures, now) },
  };
}
