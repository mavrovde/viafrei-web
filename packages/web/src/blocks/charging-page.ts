/**
 * One charging site's page from viafrei-api (viafrei-web#13), written in the main app's
 * charging page fragment contract (`renderChargingPage` in its digest), so `energyHeadOf` and `EnergyPage.astro` render
 * it unchanged: the root carries the head (`data-h1`, `data-title`, `data-description`, `data-name`, `data-street`,
 * `data-postcode`, `data-city`), then the first block (the lamp, "2/4 frei · 150 kW · CCS2, Typ 2", the Stand, the map
 * link), the table of every charge point (plug, power, state), the site's block, the charging sites nearby, the lead,
 * the facts (address, operator, town, Land, nearest junction) and the sources with the Stand.
 *
 * The reads:
 *   - `getChargingSite` by the page's slug (`getChargingSite.chargingId` takes it), with
 *     `ChargingSite.slug`, `ChargingSite.address` and `ChargePoint.connectors`. The page stands or falls with it: its
 *     404 is the 404 page (`keyNotFound`; the operation takes the slug since the contract at ecee25e5), another slug in the answer the gone page (410, never a 301), any other failure a 503.
 *   - `describeLocation` at the site's point: the town (its place page by `LocationData.gemeinde.slug`),
 *     the Land, the nearest junction (its exit page by `LocationData.junction.number`), each credited to
 *     the family the answer names for it.
 *   - `listChargingOptions` at the point, the charging card's own read (`chargingCardQuery`): its rows within
 *     `ENERGY_NEAR_M` are the other sites nearby, each a link to its own page, each with its own feed's line.
 *
 * The licence rules are the main app's (the data steward's ruling): a charging page names no fuel station and carries no
 * Tankerkönig datum; a point no feed reports a current state for is "keine Statusdaten", never free.
 */
import { pagedBody } from "../lib/card-rows.js";
import { esc, landNameOf, PAGE_HEAD_COPY, raw, statusLine, type StatusLamp } from "@viafrei/design";
import { mapLink } from "./map-app.js";
import type { ApiCache } from "../api/cache.js";
import { API_MAX_TIMEOUT_MS, apiLangOf } from "../api/client.js";
import { keyNotFound } from "../api/pending-operations.js";
import { metaOf, type Attribution } from "../home/germany-now.js";
import { creditLine, momentText } from "../home/tiles-render.js";
import { publicationText, TAGS } from "../lib/dates.js";
import { dateTimeFormat, numberFormat } from "../lib/intl-formats.js";
import { energyPath } from "../site/energy.js";
import { motorwayExitPath, MOTORWAY_NUMBER } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { isPlaceSlug, placePath } from "../site/places.js";
import { exitSlug } from "../site/slug.js";
import { STATES, statePath } from "../site/states.js";
import { berlinWhen, berlinWhenDay, contextOf, withRows, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill, plural } from "./copy.js";
import { chargingHead as chargingSearchHead, type ChargingFacts } from "./heads.js";
import { distanceText, gemeindeOf } from "./place-fuel.js";
import { isSpace, runEnd, runStart, trimEndWhere } from "../lib/text-scan.js";
import { SETTINGS } from "../lib/settings.js";
import { noteLocationAsked } from "../lib/page-timing.js";
import type { PlaceCardReads } from "./place-cards.js";
import { pricesLine, pricesOf, type Prices } from "./charging-prices.js";

export const CHARGING_SITE_PATH = "/v1/charging-options/{chargingId}" as const;
export const CHARGING_NEAR_PATH = "/v1/charging-options" as const;
export const LOCATION_PATH = "/v1/location" as const;
/** The main app's figures: the points listed one by one, the sites nearby named, and how far they are looked for. */
export const ENERGY_POINTS_SHOWN = 60;
export const ENERGY_ALTERNATIVES_SHOWN = 3;
export const ENERGY_NEAR_M = 1_500;
/** The charging card of the cards around a point: its ring and its rows (the main app's 5 km and five). */
export const CHARGING_CARD_RADIUS_M = SETTINGS.chargingCardRadiusM;
export const CHARGING_CARD_LIMIT = SETTINGS.chargingCardLimit;
export const CHARGING_LIST_PATH = CHARGING_NEAR_PATH;
/**
 * The charging card's query at `at`. A charging page reads its sites nearby off this same answer (`nearOf`), the one its
 * cards read: the answer lists the nearest sites first, so its rows within `ENERGY_NEAR_M`, the first
 * `ENERGY_ALTERNATIVES_SHOWN + 1` of them, are the rows a read of that radius and limit gives, and the page asks once.
 */
export const chargingCardQuery = (at: string) => ({ at, radius_m: CHARGING_CARD_RADIUS_M, limit: CHARGING_CARD_LIMIT });

/**
 * The sites nearby off the charging card's answer: its rows within `ENERGY_NEAR_M`, nearest first, as many as a read of
 * them would give, with those rows' credits (`withRows`). The API's contract requires every row's `distanceM` (an
 * integer, never null, in the published ChargingSite schema), so a row without one is malformed and not listed.
 */
export function nearOf(card: BlockRead | null): BlockRead | null {
  if (card === null || !Array.isArray(card.data)) return card;
  const rows = card.data
    .filter(isObj)
    .flatMap((x) => {
      const m = num(x["distanceM"]);
      return m === null || m > ENERGY_NEAR_M ? [] : [{ x, m }];
    })
    .sort((a, b) => a.m - b.m)
    .slice(0, ENERGY_ALTERNATIVES_SHOWN + 1)
    .map((r) => r.x);
  return withRows(card, rows);
}
/** The characters a page heading may hold and still stand in two lines at 375 px. */
export const HEADING_MAX = 34;
/** The most live-status dots a block draws; more points are said as "+n". */
export const CHARGING_DOTS_MAX = 12;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const noTranslate = (s: string): string => `<span translate="no">${esc(s)}</span>`;
const link = (href: string, text: string): string => `<a href="${esc(href)}" translate="no">${esc(text)}</a>`;

// --- plugs: the main app's `connectorsOf`, read from the API's labels. `ChargingConnector.type` is the plug's name in the
// answer's language (CCS2, Typ 2 / Type 2, CHAdeMO, ...), not the feed's value; a label it does not name is no plug
// (nothing inferred from the power). Compared without case or spaces.
export const CONNECTORS = ["ccs2", "type2", "chademo", "mcs"] as const;
export type Connector = (typeof CONNECTORS)[number];
const CONNECTOR_LABELS: Readonly<Record<Connector, readonly string[]>> = {
  ccs2: ["ccs2", "ccs", "combo"],
  type2: ["typ2", "type2"],
  chademo: ["chademo"],
  mcs: ["mcs"],
};
const CONNECTOR_NAME: Readonly<Record<Connector, string | null>> = { ccs2: "CCS2", type2: null, chademo: "CHAdeMO", mcs: "MCS" };
const labelKey = (label: string): string => label.replace(/\s+/gu, "").toLowerCase();
export function connectorsOf(labels: readonly string[]): Connector[] {
  const held = new Set(labels.map(labelKey));
  return CONNECTORS.filter((c) => CONNECTOR_LABELS[c].some((v) => held.has(v)));
}
/** A plug's label: Type 2 in the page's spelling, every other plug by its own name. */
const plugHtml = (lang: Lang, p: Connector): string => {
  const name = CONNECTOR_NAME[p];
  return name === null ? esc(BLOCKS_COPY[lang].energy.type2) : `<span translate="no">${esc(name)}</span>`;
};

// --- the address: the main app's `streetLine` and `address`
const houseNumberShown = (raw: string | null): string | null => (raw === null || !/[1-9]/u.test(raw) ? null : raw.trim());
/** Every run of asterisks, with the white space around it, as one space; read once, so no text can make it slow. */
function starRunsAsSpace(text: string): string {
  let out = "";
  let from = 0;
  for (let star = text.indexOf("*"); star >= 0; star = text.indexOf("*", from)) {
    out += `${text.slice(from, runStart(text, star, isSpace, from))} `;
    from = runEnd(text, runEnd(text, star, (ch) => ch === "*"), isSpace);
  }
  return out + text.slice(from);
}
export function streetLine(street: string | null, houseNumber: string | null): string | null {
  const name = starRunsAsSpace(street ?? "").trim();
  if (name === "") return null;
  const no = houseNumberShown(houseNumber);
  if (no === null) return name;
  const spelled = [...no.replace(/\s+/gu, "")].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`)).join(String.raw`\s*`);
  return new RegExp(String.raw`\S\s+${spelled}$`, "iu").test(name) ? name : `${name} ${no}`;
}
const addressOf = (street: string | null, no: string | null, city: string | null): string | null => {
  const out = [streetLine(street, no) ?? "", city ?? ""].filter((x) => x.trim() !== "").join(", ");
  return out === "" ? null : out;
};

/** The heading's first part always; each later part only while the whole stays within {@link HEADING_MAX}. */
export function fitHeading(first: string, ...rest: readonly (string | null)[]): string {
  let out = first.trim();
  for (const r of rest) {
    const x = (r ?? "").trim();
    if (x !== "" && `${out}, ${x}`.length <= HEADING_MAX) out = `${out}, ${x}`;
  }
  return out;
}
/** "Köln, Venloer Str.": the town and the street without its number, as far as two lines hold them. */
export function placeHeading(town: string | null, street: string | null): string | null {
  const t = (town ?? "").trim();
  if (t === "") return (street ?? "").trim() === "" ? null : fitHeading((street ?? "").trim());
  return fitHeading(t, street);
}

/** A point's state as the page judges it: free only for a current `available`; reserved is taken; anything else unknown. */
export type PointState = "available" | "occupied" | "out_of_order" | "stale" | "unknown";
export type Point = { readonly state: PointState; readonly at: Date | null; readonly maxKw: number | null; readonly plugs: readonly Connector[]; readonly published: boolean; /** `ChargePoint.prices`: null where the operator publishes none. */ readonly prices: Prices | null };
export type Tally = { readonly available: number; readonly occupied: number; readonly out_of_order: number; readonly stale: number; readonly unknown: number };

export type Site = {
  readonly id: string;
  readonly slug: string | null;
  readonly name: string | null;
  readonly operator: string | null;
  readonly lat: number | null;
  readonly lon: number | null;
  readonly street: string | null;
  readonly number: string | null;
  readonly postcode: string | null;
  readonly city: string | null;
  readonly points: readonly Point[];
  readonly family: string;
  /** `ChargingSite.bay`: the on-street bay sensors beside the charger, when any report. */
  readonly bay: BayTally | null;
  /** `ChargingSite.sourceEnded`: the publisher ended the row's source; its last publication, when known. */
  readonly ended: { readonly lastBodyAt: Date | null } | null;
  /** `ChargingSite.sourceVersion`: when the site's own data (not its live status) was published, as its source states it. */
  readonly published: string | null;
};
/** The bay sensors beside a charger (the main app's `BayTally`): a bay with no current reading is unknown, never free. */
export type BayTally = { readonly sensors: number; readonly free: number; readonly occupied: number; readonly unknown: number; readonly asOf: Date | null };
/** The Ladesäulenregister's family: a monthly file, never a live feed; its rows carry the register marker. */
export const REGISTER_FAMILY = "bnetza_lsr";

const dateOf = (v: unknown): Date | null => {
  const t = str(v);
  return t === null || Number.isNaN(Date.parse(t)) ? null : new Date(t);
};
export function bayOf(v: unknown): BayTally | null {
  if (!isObj(v)) return null;
  const sensors = num(v["sensors"]);
  const free = num(v["free"]);
  const occupied = num(v["occupied"]);
  const unknown = num(v["unknown"]);
  if (sensors === null || sensors < 1 || free === null || occupied === null || unknown === null) return null;
  return { sensors, free, occupied, unknown, asOf: dateOf(v["asOf"]) };
}
export function endedOf(v: unknown): { readonly lastBodyAt: Date | null } | null {
  return isObj(v) ? { lastBodyAt: dateOf(v["lastPublishedAt"]) } : null;
}

/** A point's state by the API's word; any other word is "unknown". */
const POINT_STATES: ReadonlyMap<unknown, PointState> = new Map<unknown, PointState>([
  ["available", "available"],
  ["occupied", "occupied"],
  ["reserved", "occupied"],
  ["out_of_order", "out_of_order"],
  ["stale", "stale"],
]);
const stateOf = (v: unknown): PointState => POINT_STATES.get(v) ?? "unknown";

/** The site of an answer; null when it names no site (no id or family, a malformed point list). */
export function siteOf(data: unknown): Site | null {
  if (!isObj(data)) return null;
  const id = str(data["id"]);
  const family = str(data["sourceFamily"]);
  if (id === null || family === null || !Array.isArray(data["chargePoints"])) return null;
  const place = isObj(data["place"]) ? data["place"] : {};
  const own = isObj(data["address"]) ? data["address"] : null;
  const a = own ?? (isObj(place["address"]) ? place["address"] : {});
  const loc = isObj(data["location"]) ? data["location"] : {};
  const points = data["chargePoints"].filter(isObj).map((p): Point => {
    const av = isObj(p["availability"]) ? p["availability"] : null;
    const at = av === null ? null : str(av["observedAt"]);
    const types = arr(p["connectors"]).flatMap((c) => (isObj(c) && typeof c["type"] === "string" ? [c["type"]] : []));
    return { state: stateOf(av?.["state"]), at: at === null || Number.isNaN(Date.parse(at)) ? null : new Date(at), maxKw: num(p["maxPowerKw"]), plugs: connectorsOf(types), published: av !== null, prices: pricesOf(p["prices"], p["furtherFee"]) };
  });
  return { id, slug: str(data["slug"]), name: str(data["name"]), operator: str(data["operator"]), lat: num(loc["lat"]), lon: num(loc["lon"]), street: str(a["street"]), number: str(a["number"]), postcode: str(a["postcode"]), city: str(a["city"]), points, family, bay: bayOf(data["bay"]), ended: endedOf(data["sourceEnded"]), published: str(data["sourceVersion"]) };
}

export function tallyOf(points: readonly Point[]): Tally {
  const t = { available: 0, occupied: 0, out_of_order: 0, stale: 0, unknown: 0 };
  for (const p of points) t[p.state] += 1;
  return t;
}
/** Free is green, none free amber; with nothing current the lamp does not know, and is never green. */
export function chargingLamp(t: Tally): StatusLamp {
  if (t.available + t.occupied + t.out_of_order === 0) return "unknown";
  return t.available > 0 ? "green" : "amber";
}

/** One point's state in words: "free" only for a current `available`, never for an unknown or stale point. */
function pointStateText(lang: Lang, p: Point, now: Date): string {
  const e = BLOCKS_COPY[lang].energy;
  if (p.state === "available") return e.free;
  if (p.state === "occupied") return e.occupied;
  if (p.state === "out_of_order") return e.outOfOrder;
  if (p.state === "stale" && p.at !== null) return fill(e.staleOnly, { t: berlinWhenDay(lang, p.at, now) });
  return BLOCKS_COPY[lang].place.charging.noStatus;
}

const kwText = (lang: Lang, kw: number): string => `${numberFormat(TAGS[lang], { maximumFractionDigits: 0 }).format(kw)} kW`;

/** "2/4 frei · 150 kW · CCS2, Typ 2". Only a point with a current state counts; a site with none says it has no status. */
function firstLine(lang: Lang, t: Tally, total: number, maxKw: number | null, plugs: readonly string[]): string {
  const free = chargingLamp(t) !== "unknown" ? `${String(t.available)}/${String(total)} ${esc(BLOCKS_COPY[lang].energy.free)}` : esc(BLOCKS_COPY[lang].place.charging.noStatus);
  return [free, maxKw === null ? null : esc(kwText(lang, maxKw)), plugs.length === 0 ? null : plugs.join(", ")].filter((x): x is string => x !== null).join(" · ");
}

/** The site's map link (an OpenStreetMap point), or "". */
export const mapLinkOf = (lang: Lang, s: { readonly lat: number | null; readonly lon: number | null }): string => {
  return mapLink(lang, s.lat, s.lon);
};

// --- the power class: the main app's `powerClassOf` (#1118, #1146), one rule for the card, the page and the tools
/** At most this is AC (the band `ac`); a Type 2-only site up to `AC_TYPE2_MAX_KW` is AC too (a 43 kW AC charger). */
export const AC_MAX_KW = 22.2;

/**
 * A site's static facts for its search head (owner 2026-12-22 09:35: power and plugs, never a status): the most any
 * point gives whatever its state, as the page prints it (whole kW; one that rounds to 0 is none), fast above
 * `AC_MAX_KW`, and the union of the plugs in the fixed order `CONNECTORS` — neither the points' order nor their states
 * change it.
 */
export function chargingFactsOf(lang: Lang, points: readonly Pick<Point, "maxKw" | "plugs">[]): ChargingFacts {
  const kws = points.map((p) => p.maxKw).filter((k): k is number => k !== null && Number.isFinite(k) && k > 0);
  const max = kws.length === 0 ? null : Math.max(...kws);
  const kw = max === null || Math.round(max) === 0 ? null : kwText(lang, max);
  const plugs = CONNECTORS.filter((c) => points.some((p) => p.plugs.includes(c))).map((c) => CONNECTOR_NAME[c] ?? BLOCKS_COPY[lang].energy.type2);
  return { kw, fast: kw !== null && max !== null && max > AC_MAX_KW, plugs, points: points.length > 0 };
}
export const AC_TYPE2_MAX_KW = 43.5;
export type PowerClass = "ac" | "dc" | "hpc";
/** The class's own name, the same in every language (`translate="no"` where it is printed). */
export const POWER_CLASS_NAME: Readonly<Record<PowerClass, string>> = { ac: "AC", dc: "DC", hpc: "HPC" };
/** `ac` up to 22 kW, `hpc` from 150 kW, `dc` between; null for no power; a Type 2-only site up to 43.5 kW is `ac`. */
export function powerClassOf(kw: number | null, plugs: readonly Connector[] = []): PowerClass | null {
  if (kw === null || !Number.isFinite(kw) || kw <= 0) return null;
  if (kw <= AC_MAX_KW) return "ac";
  if (plugs.length > 0 && plugs.every((c) => c === "type2") && kw <= AC_TYPE2_MAX_KW) return "ac";
  return kw >= 150 ? "hpc" : "dc";
}

/** The newest time among points of the given states, or null. */
const newestAt = (points: readonly Point[], states: readonly PointState[]): Date | null =>
  points.filter((p) => states.includes(p.state) && p.at !== null).reduce<Date | null>((m, p) => (m === null || (p.at as Date) > m ? p.at : m), null);

/**
 * The main app's `chargingAvailabilityHtml` (#711), sentence for sentence: "N von M frei" over the points with a current
 * state, the unknown and stale counts as tails, the time of the newest current status; when nothing is free the worst
 * true state ("belegt" before "außer Betrieb"); stale only: "Status von HH:MM — möglicherweise veraltet"; no status at
 * all: "keine Statusdaten" — unknown, never free.
 */
export function chargingAvailabilityHtml(lang: Lang, points: readonly Point[], now: Date): string {
  const w = BLOCKS_COPY[lang].place.charging;
  const t = tallyOf(points);
  const fresh = t.available + t.occupied + t.out_of_order;
  const unknownTail = t.unknown === 0 ? "" : `, ${fill(w.unknownTail, { n: t.unknown })}`;
  const staleAsOf = newestAt(points, ["stale"]);
  const staleAt = staleAsOf === null ? "" : berlinWhen(lang, staleAsOf, now);
  if (fresh === 0 && t.stale > 0) return `<span class="pcard__live pcard__live--stale">${esc(fill(w.staleOnly, { t: staleAt }) + unknownTail)}</span>`;
  const staleTail = t.stale === 0 ? "" : `, ${fill(w.staleTail, { n: t.stale, t: staleAt })}`;
  const statusAsOf = newestAt(points, ["available", "occupied", "out_of_order"]);
  const stamp = statusAsOf === null ? "" : ` <span class="pcard__seen">(${esc(fill(w.at, { t: berlinWhen(lang, statusAsOf, now) }))})</span>`;
  let head: string;
  if (t.available > 0) head = fill(w.free, { n: t.available, m: fresh });
  else if (t.occupied > 0) head = w.occupied;
  else if (t.out_of_order > 0) head = w.outOfOrder;
  else return `<span class="pcard__live pcard__live--unknown">${esc(w.noStatus)}</span>`;
  return `<span class="pcard__live">${esc(head + staleTail + unknownTail)}</span>${stamp}`;
}

/** The main app's `chargerBayHtml` (#580): one sensor says free, occupied or no current reading; several their counts. */
export function chargerBayHtml(lang: Lang, b: BayTally, now: Date): string {
  const w = BLOCKS_COPY[lang].place.charging;
  const at = b.asOf === null ? "" : berlinWhen(lang, b.asOf, now);
  if (b.sensors === 1) {
    if (b.free === 1) return `<span class="pcard__live">${esc(fill(w.chargerFree, { t: at }))}</span>`;
    if (b.occupied === 1) return `<span class="pcard__live">${esc(fill(w.chargerOccupied, { t: at }))}</span>`;
    return `<span class="pcard__live pcard__live--unknown">${esc(w.chargerNone)}</span>`;
  }
  if (b.free + b.occupied === 0) return `<span class="pcard__live pcard__live--unknown">${esc(fill(w.chargerManyNone, { n: b.sensors }))}</span>`;
  const parts = [fill(w.freeN, { n: b.free }), fill(w.occupiedN, { n: b.occupied }), ...(b.unknown > 0 ? [fill(w.unknownN, { n: b.unknown })] : [])];
  return `<span class="pcard__live">${esc(fill(w.chargerMany, { parts: parts.join(", "), t: at }))}</span>`;
}

/** The main app's `endedSourceDate`: the day in Berlin, "13 Oct 2026" in English, "13.10.2026" elsewhere. */
export function endedSourceDate(lang: Lang, at: Date): string {
  const opts: Intl.DateTimeFormatOptions = lang === "en" ? { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Berlin" } : { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" };
  return withoutYearMark(dateTimeFormat(TAGS[lang], opts).format(at));
}
/** A date without the Russian year mark "г." it ends with and the white space before it. */
export const withoutYearMark = (text: string): string => (text.endsWith("г.") ? trimEndWhere(text.slice(0, -2), isSpace) : text);
/** "zuletzt veröffentlicht am 13.10.2026, Quelle eingestellt", or "Quelle eingestellt" with no date (#844). */
export function endedSourceLine(lang: Lang, lastBodyAt: Date | null): string {
  const w = BLOCKS_COPY[lang].place.charging;
  return lastBodyAt === null ? w.endedUndated : fill(w.ended, { d: endedSourceDate(lang, lastBodyAt) });
}

/** A row's map link after its distance on a card: " · <link>", or "" (the main app's `mapPart`). */
export const chargingMapPart = (lang: Lang, s: Site): string => {
  const m = mapLinkOf(lang, s);
  return m === "" ? "" : ` · ${m}`;
};
/** How far an ended source's site yields in a list (#884): at the same distance a current source's site comes first. */
export const ENDED_SOURCE_YIELD_M = 100;

/** The dots: one per point with a live state, at most `CHARGING_DOTS_MAX` then "+n"; none where no point is current. */
function dotsHtml(t: Tally): string {
  if (t.available + t.occupied + t.out_of_order === 0) return "";
  const dot = (cls: string, n: number): string[] => new Array<string>(n).fill(`<span class="evst__dot evst__dot--${cls}"></span>`);
  const kinds = [...dot("free", t.available), ...dot("taken", t.occupied), ...dot("out", t.out_of_order), ...dot("none", t.stale + t.unknown)];
  const more = kinds.length > CHARGING_DOTS_MAX ? `<span class="evst__more">+${String(kinds.length - CHARGING_DOTS_MAX)}</span>` : "";
  return `<span class="evst__dots" aria-hidden="true">${kinds.slice(0, CHARGING_DOTS_MAX).join("")}${more}</span> `;
}

/**
 * The main app's `chargingBlockHtml` (#1118), one site's block, the same on the page and on the place card:
 *  1. the operator as a text badge, the site's own name where it is not the operator's, the address, then `where`
 *     (the card's distance and map link, the page's map link); the badge and name link the site's page (`page`);
 *  2. the highest power with its class chip, the points, a chip per plug the source publishes;
 *     then what it costs, when published (`pricesLine`): all prices of one point, on the site's own page (`prices` "all")
 *     every different one;
 *  3. the live state: the dots and the availability words where a feed states any point's (a register row states
 *     none, and says nothing here), or an ended source's line in their place;
 *  4. only when present: the bay beside the charger and the register marker with the register's own date;
 *  5. only when the source states it: when the site's data was published, on a line of its own, apart from the live
 *     status and its time (`Site.published`). It names no publisher (a collected feed's is not the operator): the
 *     credit line does. A register row's date stands with its marker.
 */
export function chargingBlockHtml(lang: Lang, s: Site, now: Date, where: string, page: string | null = null, prices: "one" | "all" = "one"): string {
  const extra = [...(s.bay === null ? [] : [chargerBayHtml(lang, s.bay, now)]), ...(s.family === REGISTER_FAMILY ? [registerHtml(lang, s)] : [])];
  const extraLine = extra.length === 0 ? "" : `<div class="evst__extra">${extra.join(" · ")}</div>`;
  return `${chargingHead(s, where, page)}${chargingPowerLine(lang, s)}${pricesLine(lang, s.points, prices === "all", now)}${chargingLive(lang, s, now)}${extraLine}${siteDataLine(lang, s)}`;
}

/** The register marker, with the day of the register the row was read from, when stated. */
function registerHtml(lang: Lang, s: Site): string {
  const day = s.published === null ? null : publicationText(s.published, lang);
  return esc(BLOCKS_COPY[lang].place.charging.register) + (day === null ? "" : ` (${esc(day)})`);
}

/** When the site's data was published; "" when the source states none or none that can be read. */
function siteDataLine(lang: Lang, s: Site): string {
  const t = s.published === null || s.family === REGISTER_FAMILY ? null : publicationText(s.published, lang);
  return t === null ? "" : `<div class="evst__data">${esc(fill(BLOCKS_COPY[lang].place.charging.siteData, { t }))}</div>`;
}

/** A charging block's first line: the operator's badge, the site's own name, the address and `where`. */
function chargingHead(s: Site, where: string, page: string | null): string {
  const badge = s.operator === null ? "" : `<span class="evst__op" translate="no">${esc(s.operator)}</span> `;
  const own = s.name !== null && s.name.toLowerCase() !== (s.operator ?? "").toLowerCase() ? s.name : null;
  const address = addressOf(s.street, s.number, s.city);
  const label = own ?? (s.operator === null ? address : null);
  const name = label === null ? "" : `<strong>${noTranslate(label)}</strong> `;
  const addr = address !== null && address !== label ? `<span class="pcard__addr">${noTranslate(address)}</span> ` : "";
  const badgeName = badge + name;
  const who = page === null || badgeName === "" ? badgeName : `<a class="evst__page" href="${esc(page)}">${badgeName.trimEnd()}</a> `;
  return `<div class="evst__head">${who}${addr}<span class="evst__where">${where}</span></div>`;
}

/** A charging block's power line: the highest power with its class chip, the points, a chip per plug; "" with none. */
function chargingPowerLine(lang: Lang, s: Site): string {
  const k = BLOCKS_COPY[lang].place.charging;
  const powers = s.points.map((p) => p.maxKw).filter((x): x is number => x !== null && x > 0);
  const maxKw = powers.length === 0 ? null : Math.max(...powers);
  const plugs = [...new Set(s.points.flatMap((x) => x.plugs))];
  const cls = powerClassOf(maxKw, plugs);
  const power: string[] = [];
  if (maxKw !== null && cls !== null) {
    const kw = `<span class="evst__kw num">${esc(numberFormat(TAGS[lang], { maximumFractionDigits: 0 }).format(maxKw))}</span>`;
    const upTo = esc(fill(k.upTo, { kw: "\u0000" })).replace("\u0000", () => kw);
    power.push(`<span class="evst__max">${upTo}</span>`, `<span class="evst__class" translate="no">${POWER_CLASS_NAME[cls]}</span>`);
  }
  if (s.points.length > 0) power.push(`<span class="evst__pts">${esc(plural(lang, k.points, s.points.length))}</span>`);
  for (const p of plugs) power.push(`<span class="evst__plug">${plugHtml(lang, p)}</span>`);
  return power.length === 0 ? "" : `<div class="evst__power">${power.join(" ")}</div>`;
}

/** A charging block's live line: an ended source's line, or the dots and words where a feed states a point's state. */
function chargingLive(lang: Lang, s: Site, now: Date): string {
  if (s.ended !== null) return `<div class="evst__live">${esc(endedSourceLine(lang, s.ended.lastBodyAt))}</div>`;
  if (!s.points.some((p) => p.published)) return "";
  return `<div class="evst__live">${dotsHtml(tallyOf(s.points))}${chargingAvailabilityHtml(lang, s.points, now)}</div>`;
}

/** One optional head attribute: ` data-<name>="…"`, or "" when the value is null. */
const dataAttr = (name: string, v: string | null): string => (v === null ? "" : ` data-${name}="${esc(v)}"`);

/** The page's head attributes (the shell reads and strips them). */
function headAttrs(o: { h1: string | null; title: string; description: string; name: string; street: string | null; postcode: string | null; city: string | null; slug: string }): string {
  return (
    ` data-kind="charging" data-slug="${esc(o.slug)}"` +
    dataAttr("h1", o.h1) +
    ` data-title="${esc(o.title)}" data-description="${esc(o.description)}" data-name="${esc(o.name)}"` +
    ` data-robots="index, follow"` +
    dataAttr("street", o.street) +
    dataAttr("postcode", o.postcode) +
    dataAttr("city", o.city)
  );
}

/** Where the site lies, as `describeLocation` names it: the town with its page, the Land, the nearest junction. */
export type Whereabouts = { readonly town: { readonly name: string; readonly slug: string | null; readonly family: string | null } | null; readonly land: { readonly code: string; readonly family: string | null } | null; readonly exit: { readonly road: string; readonly number: string | null; readonly name: string; readonly metres: number; readonly family: string | null } | null };

type Obj = Readonly<Record<string, unknown>>;
const objOf = (v: unknown): Obj | null => (isObj(v) ? v : null);
function townOf(g: Obj | null): Whereabouts["town"] {
  const name = str(g?.["name"]);
  if (name === null) return null;
  const slug = str(g?.["slug"]);
  return { name, slug: slug !== null && isPlaceSlug(slug) ? slug : null, family: str(g?.["sourceFamily"]) };
}
function landOf(st: Obj | null): Whereabouts["land"] {
  const code = str(st?.["code"]);
  return code !== null && /^(0[1-9]|1[0-6])$/u.test(code) ? { code, family: str(st?.["sourceFamily"]) } : null;
}
function exitOf(j: Obj | null): Whereabouts["exit"] {
  const road = str(j?.["road"]);
  const name = str(j?.["name"]);
  const metres = num(j?.["distanceM"]);
  return road !== null && MOTORWAY_NUMBER.test(road) && name !== null && metres !== null ? { road, number: str(j?.["number"]), name, metres, family: str(j?.["sourceFamily"]) } : null;
}
/**
 * The description of a page's point as the page's own answer carries it (`whereabouts` of `getChargingSite` and
 * `getStationPage`, viafrei-api 2.12.0: `describeLocation`'s data for the same key and point, its sources credited in
 * the page's own meta), as the read `describeLocation` would be: a page that has it asks its point once, not twice, and
 * its card reads wait for one answer less. Null when the answer carries none (an older API, a key without the scope, or
 * the API's own read of it failed), or licence notes it does not split by family: which of them the description's
 * sources owe is then unknown, and a card crediting them would print every note of the page (`looseNotes`). Null too
 * when a source the description names has no credit in the page's meta: a card takes its credit there by family, so it
 * would show the fact and drop the credit. The page then asks `describeLocation` itself, as before, and its line counts
 * it (`noteLocationAsked`).
 */
export function whereaboutsReadOf(page: BlockRead): BlockRead | null {
  const w = objOf(objOf(page.data)?.["whereabouts"]);
  const { notes, notesByFamily } = page.meta;
  const unsplit = notes.condition.length + notes.purpose.length > 0 && Object.keys(notesByFamily).length === 0;
  if (w === null || unsplit) return null;
  const credited = new Set(page.meta.attribution.map((a) => a.family));
  const named = Object.values(w).flatMap((x) => str(objOf(x)?.["sourceFamily"]) ?? []);
  return named.every((f) => credited.has(f)) ? { ...page, data: w } : null;
}
export function whereaboutsOf(data: unknown): Whereabouts {
  const d = objOf(data);
  return { town: townOf(objOf(d?.["gemeinde"])), land: landOf(objOf(d?.["state"])), exit: exitOf(objOf(d?.["junction"])) };
}

/** The other sites nearby, each a page: the site itself and a site without a page left out, the nearest first. */
export type NearSite = { readonly slug: string; readonly label: string; readonly metres: number; readonly family: string };
export function nearSitesOf(data: unknown, own: Pick<Site, "slug" | "id"> | null): readonly NearSite[] {
  return arr(data)
    .filter(isObj)
    .flatMap((x): NearSite[] => {
      const slug = str(x["slug"]);
      const metres = num(x["distanceM"]);
      const family = str(x["sourceFamily"]);
      if (slug === null || (own !== null && (slug === own.slug || str(x["id"]) === own.id)) || metres === null || family === null) return [];
      const a = isObj(x["address"]) ? x["address"] : {};
      const who = str(x["operator"]) ?? str(x["name"]) ?? "";
      const label = [who, str(a["street"]) ?? ""].filter((s) => s !== "").join(", ");
      return [{ slug, label: label === "" ? slug : label, metres, family }];
    })
    .sort((a, b) => a.metres - b.metres);
}

export type ChargingReads = { readonly site: BlockRead; readonly slug: string; readonly location: BlockRead | null; readonly near: BlockRead | null };

/** The fragment; null when the site's answer names no site. */
export function renderChargingPage(lang: Lang, reads: ChargingReads, now: Date): string | null {
  const s = siteOf(reads.site.data);
  if (s === null) return null;
  const e = BLOCKS_COPY[lang].energy;
  const w = reads.location === null ? { town: null, land: null, exit: null } : whereaboutsOf(reads.location.data);
  const name = s.operator ?? s.name ?? (streetLine(s.street, null) ?? s.id);
  const town = w.town?.name ?? s.city;
  const address = addressOf(s.street, s.number, [s.postcode, s.city].filter((x) => x !== null).join(" ") || null);
  // the search head (`heads.ts`): the site's own record and static facts only — its own town, never the whereabouts'
  // (a read that can fail); a row naming no one is the page's noun, never its id
  const { title, description } = chargingSearchHead(lang, { who: s.operator, own: s.name, street: streetLine(s.street, s.number), postcode: s.postcode, town: s.city }, chargingFactsOf(lang, s.points));
  const t = tallyOf(s.points);
  const { facts, used } = chargingFacts(lang, s, w, address);
  // the sites nearby: only those whose own feed's line the answer carries (a row that cannot be credited is not shown)
  const nearFamilies = new Map<string, Attribution>((reads.near?.meta.attribution ?? []).map((a) => [a.family, a] as const));
  const near = reads.near === null ? [] : nearSitesOf(reads.near.data, s).filter((n) => nearFamilies.has(n.family)).slice(0, ENERGY_ALTERNATIVES_SHOWN);
  const nearList =
    near.length === 0
      ? ""
      : `<h2>${esc(e.nearCharging)}</h2><ul class="energypage__near">${near.map((n) => nearItem(lang, n)).join("")}</ul>`;
  const credits = pageCredits(reads, near, nearFamilies, used);
  const ctx = contextOf(lang, reads.site);
  const attrs = headAttrs({ h1: placeHeading(town, s.street), title, description, name, street: streetLine(s.street, s.number), postcode: s.postcode, city: s.city, slug: reads.slug });
  const sources = [...new Map([...credits.values()].map((a) => [`${a.text}\u0000${a.licence}`, a] as const)).values()].map((a) => creditLine(ctx, a)).join("");
  return (
    `<section class="energypage energypage--charging" id="energypage"${attrs}>` +
    chargingFirst(lang, s, t, now) +
    pointsTable(lang, s, now) +
    `<div class="energypage__site">${chargingBlockHtml(lang, s, now, mapLinkOf(lang, s), null, "all")}</div>` +
    nearList +
    `<p class="energypage__lead">${esc(e.chargingLead)}</p>` +
    `<ul class="energypage__facts">${facts.join("")}</ul>` +
    `<footer class="energypage__src"><h2>${esc(e.sources)}</h2>${sources}<p class="energypage__stand">${esc(momentText(lang, now, now))}</p></footer>` +
    `</section>`
  );
}

/** A nearby site's list item: its page link and its distance. */
export function nearItem(lang: Lang, n: NearSite): string {
  return `<li>${link(energyPath("charging", lang, n.slug), n.label)} <span class="energypage__dist">${esc(distanceText(lang, n.metres))}</span></li>`;
}

/** The sources: the site's answer's lines, the nearby sites' own, and the lines of the places the facts name, each line once (two families of one publication print one). */
function pageCredits(reads: ChargingReads, near: readonly NearSite[], nearFamilies: ReadonlyMap<string, Attribution>, used: readonly (string | null)[]): Map<string, Attribution> {
  const credits = new Map<string, Attribution>();
  for (const a of reads.site.meta.attribution) credits.set(a.family, a);
  for (const n of near) credits.set(n.family, nearFamilies.get(n.family) as Attribution);
  for (const f of used) {
    const a = f === null ? undefined : reads.location?.meta.attribution.find((x) => x.family === f);
    if (a !== undefined) credits.set(a.family, a);
  }
  return credits;
}

/** The page's points table, "+n" past the shown count and the no-live note; "" without a point. */
function pointsTable(lang: Lang, s: Site, now: Date): string {
  const e = BLOCKS_COPY[lang].energy;
  const rows = s.points.slice(0, ENERGY_POINTS_SHOWN).map((p) => {
    const power = p.maxKw === null ? "–" : kwText(lang, p.maxKw);
    return `<tr><td>${p.plugs.length === 0 ? "–" : p.plugs.map((x) => plugHtml(lang, x)).join(", ")}</td><td class="num">${esc(power)}</td><td class="evpt evpt--${p.state}">${esc(pointStateText(lang, p, now))}</td></tr>`;
  });
  const more = s.points.length > ENERGY_POINTS_SHOWN ? `<p>+${String(s.points.length - ENERGY_POINTS_SHOWN)}</p>` : "";
  if (rows.length === 0) return "";
  const table = pagedBody(lang, rows, "energy-points-rest");
  const noLive = s.points.some((p) => p.published) ? "" : `<p class="energypage__nolive">${esc(e.noLive)}</p>`;
  return (
    `<h2>${esc(e.points)}</h2><div class="fuelst__wrap"><table class="evpts"><thead><tr><th scope="col">${esc(e.plug)}</th><th scope="col">${esc(e.power)}</th><th scope="col">${esc(e.state)}</th></tr></thead>${table.body}</table></div>${table.fold}${more}` +
    noLive
  );
}

/** The facts: the address, the operator, the town, the Land and the nearest junction, each a link where a page exists; with the families of the places they name. */
function chargingFacts(lang: Lang, s: Site, w: Whereabouts, address: string | null): { readonly facts: readonly string[]; readonly used: readonly (string | null)[] } {
  const e = BLOCKS_COPY[lang].energy;
  const facts = [`<li>${esc(e.address)}: ${address === null ? "–" : noTranslate(address)}</li>`, ...(s.operator === null ? [] : [`<li>${esc(e.operator)}: ${noTranslate(s.operator)}</li>`])];
  const used: (string | null)[] = [];
  if (w.town !== null) {
    facts.push(`<li>${esc(e.town)}: ${w.town.slug === null ? noTranslate(w.town.name) : link(placePath(lang, w.town.slug), w.town.name)}</li>`);
    used.push(w.town.family);
  }
  const land = w.land === null ? null : STATES[Number(w.land.code) - 1];
  const landName = w.land === null ? null : landNameOf(lang, w.land.code);
  if (land !== undefined && land !== null && landName !== null) {
    facts.push(`<li>${esc(e.land)}: ${link(statePath(lang, land.slug), landName)}</li>`);
    used.push(w.land?.family ?? null);
  }
  if (w.exit !== null) {
    const exitNo = w.exit.number === null ? "" : `${w.exit.number} `;
    const label = `${w.exit.road} ${exitNo}${w.exit.name}`;
    facts.push(`<li>${esc(e.exit)}: ${link(motorwayExitPath(lang, w.exit.road, exitSlug({ no: w.exit.number, name: w.exit.name })), label)} <span class="energypage__dist">${esc(distanceText(lang, w.exit.metres))}</span></li>`);
    used.push(w.exit.family);
  }
  return { facts, used };
}

/** The page's first block: the operator, the status line and the route link. */
function chargingFirst(lang: Lang, s: Site, t: Tally, now: Date): string {
  const e = BLOCKS_COPY[lang].energy;
  const lamp = chargingLamp(t);
  const plugs = [...new Set(s.points.flatMap((p) => p.plugs))].map((p) => plugHtml(lang, p));
  const powers = s.points.map((p) => p.maxKw).filter((x): x is number => x !== null && x > 0);
  const route = mapLinkOf(lang, s);
  return (
    `<div class="pagefirst" id="page-first">` +
    (s.operator === null ? "" : `<p class="energypage__who" translate="no">${esc(s.operator)}</p>`) +
    String(statusLine({ lamp, lampWord: raw(esc(PAGE_HEAD_COPY[lang].lamp[lamp])), sentence: raw(firstLine(lang, t, s.points.length, powers.length === 0 ? null : Math.max(...powers), plugs)), stand: raw(esc(fill(e.stand, { t: berlinWhenDay(lang, now, now) }))), id: "energy-status" })) +
    (route === "" ? "" : `<p class="energypage__first">${route}</p>`) +
    `</div><!--/page-first-->`
  );
}

/**
 * The heading of the page's around block, as the main app names a charging site's cards: the operator (else the site's
 * own name) and the street, then the town the cards are read in ("In der Nähe von TankE GmbH, Ludwigstr., Köln"); the
 * slug when the site names neither, the town left out when unknown or already the name.
 */
export function areaLabelOf(s: Pick<Site, "operator" | "name" | "street">, town: string | null, slug: string): string {
  const name = [s.operator ?? s.name ?? "", s.street ?? ""].map((x) => x.trim()).filter((x) => x !== "").join(", ") || slug;
  const t = (town ?? "").trim();
  return t === "" || t === name ? name : `${name}, ${t}`;
}

/** What the page's address resolves to: the page, the 404 page, the gone page for an answer under another slug (410, never a 301), or a 503. */
export type ChargingResolved =
  | {
      readonly kind: "page";
      readonly html: string;
      readonly at: string | null;
      readonly label: string;
      readonly place: { readonly label: string; readonly slug: string } | null;
      readonly own: { readonly slug: string };
      /** The around block's cards, when the page read them itself (`cardsOf`): its sites nearby are their charging card. */
      readonly cards?: PlaceCardReads;
    }
  | { readonly kind: "missing" }
  /** The API answers the site under another slug: this address is an older one, gone for good. */
  | { readonly kind: "gone" }
  | { readonly kind: "failed" };

/** The around block's cards of the site's point, read once its Gemeinde is known (the bundled read), within `timeoutMs`. */
export type ChargingCardsOf = (at: string, place: { readonly label: string; readonly slug: string } | null, timeoutMs: number) => Promise<PlaceCardReads>;

const blockOf = (answer: Awaited<ReturnType<ApiCache["get"]>>): BlockRead | null => {
  if (answer.state !== "fresh" && answer.state !== "stale") return null;
  const e = answer.envelope as { readonly data?: unknown; readonly meta?: unknown };
  const meta = metaOf(e.meta);
  return meta === null ? null : { data: e.data, meta, heldMs: answer.ageMs, stale: answer.state === "stale" };
};

/** The reads and the fragment of one site by its page slug (the slug already checked by `isEnergySlug`). */
/**
 * The reads and the fragment of one site by its page slug (the slug already checked by `isEnergySlug`). With `cardsOf`
 * (the bundled card read) the around block's cards are read here, once the whereabouts name the site's Gemeinde, and
 * the sites nearby are their charging card's rows: the very answer the single nearby read gets (`chargingCardQuery`),
 * so the page asks it once. The page renders as one response, nothing painted before the cards: waiting for them costs
 * the page nothing it did not wait for before, as the cards were asked after the whereabouts in either mode.
 */
export async function readChargingPage(cache: ApiCache, lang: Lang, slug: string, o: { readonly timeoutMs?: number; readonly now?: () => Date; readonly cardsOf?: ChargingCardsOf } = {}): Promise<ChargingResolved> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  // the page's one deadline: the reads after the site's are given what is left of it, so a queued read waits within
  // the page's time, never a deadline of its own after it
  const endsAt = Date.now() + (o.timeoutMs ?? API_MAX_TIMEOUT_MS);
  const apiLang = apiLangOf(lang);
  // the one read the page cannot stand without: a refusal (429) with nothing held is asked again (`essential`), so a
  // busy moment of the API's admission is a slower page, not a 503
  const answer = await cache.get<unknown, typeof CHARGING_SITE_PATH>(CHARGING_SITE_PATH, { chargingId: slug }, { apiLang, essential: true, ...t });
  // the API takes the slug, so its 404 is the 404 page (keyNotFound: the operation takes the slug since the contract at ecee25e5)
  if (answer.state === "not-found") return keyNotFound("getChargingSite") === "missing" ? { kind: "missing" } : { kind: "failed" };
  const site = blockOf(answer);
  const s = site === null ? null : siteOf(site.data);
  if (site === null || s === null) return { kind: "failed" };
  if (s.slug !== null && s.slug !== slug) return { kind: "gone" };
  const at = s.lat === null || s.lon === null ? null : `${s.lat.toFixed(5)},${s.lon.toFixed(5)}`;
  // the page's own whereabouts (its town, its Gemeinde): the site's answer carries them; one without them is asked for
  // them, started before any card read when calls queue
  const told = whereaboutsReadOf(site);
  const whereabouts = async (p: string): Promise<BlockRead | null> => {
    if (told !== null) return told;
    noteLocationAsked();
    return blockOf(await cache.get<unknown, typeof LOCATION_PATH>(LOCATION_PATH, { at: p }, { apiLang, first: true, timeoutMs: Math.max(1, endsAt - Date.now()) }));
  };
  let cards: PlaceCardReads | undefined;
  let location: BlockRead | null = null;
  let near: BlockRead | null = null;
  if (at !== null && o.cardsOf !== undefined) {
    location = await whereabouts(at);
    cards = await o.cardsOf(at, location === null ? null : gemeindeOf(location.data, { nearest: true }), Math.max(1, endsAt - Date.now()));
    near = nearOf(cards.charging);
  } else if (at !== null) {
    [location, near] = await Promise.all([
      whereabouts(at),
      // the charging card's own read (one cached answer for both): the sites nearby are its nearest rows
      cache.get<unknown, typeof CHARGING_NEAR_PATH>(CHARGING_NEAR_PATH, chargingCardQuery(at), { apiLang, timeoutMs: Math.max(1, endsAt - Date.now()) }).then((a) => nearOf(blockOf(a))),
    ]);
  }
  const html = renderChargingPage(lang, { site, slug, location, near }, o.now?.() ?? new Date());
  const town = location === null ? null : (whereaboutsOf(location.data).town?.name ?? null);
  const place = location === null ? null : gemeindeOf(location.data, { nearest: true });
  return html === null ? { kind: "failed" } : { kind: "page", html, at, label: areaLabelOf(s, town, slug), place, own: { slug }, ...(cards === undefined ? {} : { cards }) };
}
