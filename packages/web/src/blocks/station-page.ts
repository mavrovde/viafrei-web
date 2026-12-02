/**
 * A station page from the API (`WEB_API_SOURCES` `station`, viafrei-web#13), written in the main app's station
 * fragment contract so `StationPage.astro` renders it unchanged: the name line (`stpage__name`, lifted into the H1 by
 * `station-head.ts`), the first screen (`#page-first`, lifted by `liftPlaceFirst`: the rail lamp's status line and the
 * jump chips), the register's kicker, address and identifiers, then the cards — the departure board, DB's train board,
 * the lifts and escalators, the platforms, the disruptions and the facilities.
 *
 * The reads: `getStationPage` by the station's slug (the proposed `getStationPage.stationId`; the page stands or falls
 * with it), and beside it `listStationDepartures`, `listStationFacilities` (by the same slug, proposed likewise) and,
 * for a station with an EVA number, `getTrainBoard`. DB Timetables' board stands under CC BY 4.0 and the API never
 * blends it with a share-alike source, so it is a card of its own with its own credit, never rows in the DELFI board.
 * A read that fails says so in its card; nothing is guessed. No fuel datum is read here: the place cards of the
 * station's point (`placeCardsArea`) keep the fuel card the person-gated fragment.
 */
import { esc, jumpLinks, LAND_KEYS, landNameOf, raw, statusLine, type StatusLamp } from "@viafrei/design";
import { mapPart } from "./map-app.js";
import type { ApiCache } from "../api/cache.js";
import type { StationFacts } from "../lib/station.js";
import type { Lang } from "../site/pages.js";
import { atOf, berlinWhen, contextOf, creditsOf, readBlock, sourcesFoot, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { departuresOf, departuresTable, modeChipsHtml, travelModeOf, type Departure } from "./departures.js";
import { boardChoicesOf, boardFilterForm, boardParams, boardStartOf, isFiltered, NO_FILTER, type BoardChoices, type BoardFilter, type BoardSide } from "./station-board-filter.js";
import { LOCATION_PATH, whereaboutsOf } from "./charging-page.js";
import { nearbyQuery } from "./place-cards.js";
import { distanceText } from "./place-fuel.js";
import { motorwayPath, MOTORWAY_NUMBER } from "../site/motorways.js";
import { placePath } from "../site/places.js";
import { isStationSlug, stationPath } from "../site/stations.js";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);

/** The most rows each list asks: the released document's maxima for the board (15), DB's board and the lifts. */
export const STATION_LIMITS = { board: 15, trains: 20, lifts: 50 } as const;

// --- around the station and its connections: the main app's `aroundCard` and `connectionsCard` (#1041)
/** The places around a station: a walk from the entrance (the main app's `STATION_AROUND_M`), at most so many a kind. */
export const STATION_AROUND_M = 300;
export const STATION_AROUND_PER_KIND = 3;
/** The closed list of kinds, each the OpenStreetMap `category=value` pairs that answer it, and the need that holds them. */
export const STATION_POI_KINDS = {
  pharmacy: { pairs: ["amenity=pharmacy", "healthcare=pharmacy"], need: "health" },
  food: { pairs: ["amenity=restaurant", "amenity=fast_food", "amenity=cafe", "shop=bakery"], need: "food" },
  supermarket: { pairs: ["shop=supermarket", "building=supermarket"], need: "groceries" },
  police: { pairs: ["amenity=police"], need: "police" },
  atm: { pairs: ["amenity=atm"], need: "money" },
  hotel: { pairs: ["tourism=hotel", "building=hotel"], need: "lodging" },
} as const;
export type StationPoiKind = keyof typeof STATION_POI_KINDS;
export const STATION_POI_ORDER: readonly StationPoiKind[] = ["pharmacy", "food", "supermarket", "police", "atm", "hotel"];
/** The stations near one (the main app's neighbour statement): within 25 km, at most five, the station itself left out. */
export const STATION_NEAR_M = 25_000;
export const STATION_NEIGHBOURS = 5;
/** The junctions near a station: those of the nearby read (15 km), at most twelve, a numbered motorway's only. */
export const STATION_JUNCTIONS = 12;

const nameHtml = (s: string): string => `<span translate="no">${esc(s)}</span>`;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export type AroundItem = { readonly kind: StationPoiKind; readonly name: string; readonly street: string | null; readonly houseNo: string | null; readonly metres: number; readonly lat: number | null; readonly lon: number | null; readonly family: string | null };
/** The places of the nearby answer's needs within `STATION_AROUND_M`, by kind, nearest first, at most so many a kind. */
export function aroundItemsOf(data: unknown): readonly AroundItem[] | null {
  if (!isObj(data) || !Array.isArray(data["needs"])) return null;
  const needs = data["needs"].filter(isObj);
  return STATION_POI_ORDER.flatMap((kind) => {
    const k = STATION_POI_KINDS[kind];
    const places = arr(needs.find((n) => n["need"] === k.need)?.["places"]).filter(isObj);
    return places
      .flatMap((x): AroundItem[] => {
        const name = str(x["name"]);
        const metres = num(x["distanceM"]);
        const pair = str(x["kind"]);
        if (name === null || metres === null || metres > STATION_AROUND_M || pair === null || !(k.pairs as readonly string[]).includes(pair)) return [];
        const loc = isObj(x["location"]) ? x["location"] : {};
        return [{ kind, name, street: str(x["street"]), houseNo: str(x["houseNo"]), metres, lat: num(loc["lat"]), lon: num(loc["lon"]), family: str(x["sourceFamily"]) }];
      })
      .sort((a, b) => a.metres - b.metres)
      .slice(0, STATION_AROUND_PER_KIND);
  });
}

/** Around the station: the pharmacies, food, supermarkets, police, cash machines and hotels within a walk, by kind. */
export function aroundCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const k = BLOCKS_COPY[lang].station.around;
  const items = r === null ? null : aroundItemsOf(r.data);
  if (r === null || items === null) return card("around", k.title, leadP(k.error));
  if (items.length === 0) return card("around", k.title, leadP(fill(k.none, { m: STATION_AROUND_M })) + staleHtml(lang, r, now), footOf(lang, r, ["osm"]));
  const groups = STATION_POI_ORDER.flatMap((kind) => {
    const xs = items.filter((x) => x.kind === kind);
    if (xs.length === 0) return [];
    const li = xs.map((x) => {
      const addr = x.street === null ? "" : ` · ${nameHtml(x.houseNo === null ? x.street : `${x.street} ${x.houseNo}`)}`;
      return `<li>${nameHtml(x.name)} <span class="pcard__sub">${esc(distanceText(lang, x.metres))}${addr}${mapPart(lang, x.lat, x.lon)}</span></li>`;
    });
    return [`<h3 class="stpage__h3">${esc(k.kinds[kind])}</h3><ul class="stpage__list">${li.join("")}</ul>`];
  });
  return card("around", k.title, leadP(fill(k.lead, { m: STATION_AROUND_M })) + groups.join("") + staleHtml(lang, r, now), footOf(lang, r, items.map((x) => x.family)));
}

/**
 * The connections: the town the station lies in (its place page), the motorway junctions near it (each its motorway's
 * page) and the stations near it (each its page). Nothing to say, no card; each part credits its own answer's lines.
 */
export function connectionsCard(lang: Lang, h: StationHeader, location: BlockRead | null, nearby: BlockRead | null, stations: BlockRead | null): string {
  const k = BLOCKS_COPY[lang].station.connections;
  const parts: string[] = [];
  const feet: string[] = [];
  const town = location === null ? null : whereaboutsOf(location.data).town;
  if (location !== null && town !== null && town.slug !== null) {
    parts.push(`<p class="stpage__block"><strong>${esc(k.place)}</strong>: <a href="${esc(placePath(lang, town.slug))}" translate="no">${esc(town.name)}</a></p>`);
    feet.push(footOf(lang, location, [town.family]));
  }
  const junctions = nearby === null || !isObj(nearby.data) ? [] : arr(nearby.data["junctions"]).filter(isObj).flatMap((j) => {
    const road = str(j["road"]);
    const name = str(j["name"]);
    const metres = num(j["distanceM"]);
    return road === null || name === null || metres === null || !MOTORWAY_NUMBER.test(road) ? [] : [{ road, name, no: str(j["number"]), metres, family: str(j["sourceFamily"]) }];
  }).sort((a, b) => a.metres - b.metres).slice(0, STATION_JUNCTIONS);
  if (nearby !== null && junctions.length > 0) {
    const li = junctions.map((x) => `<li><a href="${esc(motorwayPath(lang, x.road))}" translate="no">${esc(x.road)} · ${esc(x.name)}${x.no === null ? "" : ` (${esc(x.no)})`}</a> <span class="pcard__sub">${esc(fill(k.km, { km: (x.metres / 1000).toFixed(1) }))}</span></li>`);
    parts.push(`<h3 class="stpage__h3">${esc(k.motorways)}</h3><ul class="stpage__list">${li.join("")}</ul>`);
    feet.push(footOf(lang, nearby, junctions.map((x) => x.family)));
  }
  const near = stations === null ? [] : arr(stations.data).filter(isObj).flatMap((x) => {
    const slug = str(x["slug"]);
    const name = str(x["name"]);
    const metres = num(x["distanceM"]);
    return slug === null || !isStationSlug(slug) || slug === h.slug || name === null || name === h.name || metres === null ? [] : [{ slug, name, metres, family: str(x["sourceFamily"]) }];
  }).filter((x, i, all) => all.findIndex((y) => y.slug === x.slug) === i).sort((a, b) => a.metres - b.metres).slice(0, STATION_NEIGHBOURS);
  if (stations !== null && near.length > 0) {
    const li = near.map((x) => `<li><a href="${esc(stationPath(lang, x.slug))}" translate="no">${esc(x.name)}</a> <span class="pcard__sub">${esc(distanceText(lang, x.metres))}</span></li>`);
    parts.push(`<h3 class="stpage__h3">${esc(k.stations)}</h3><ul class="stpage__list">${li.join("")}</ul>`);
    feet.push(footOf(lang, stations, near.map((x) => x.family)));
  }
  if (parts.length === 0) return "";
  return card("connections", k.title, parts.join(""), [...new Set(feet)].join(""));
}

/** The page's answer by section id (`getStationPage`: header, rail_ampel, …, each present). */
export type StationSections = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

export function sectionsOf(data: unknown): StationSections | null {
  if (!isObj(data) || !Array.isArray(data["sections"])) return null;
  const out: Record<string, Record<string, unknown>> = {};
  for (const s of data["sections"]) if (isObj(s) && typeof s["id"] === "string") out[s["id"]] = s;
  return isObj(out["header"]) && isObj(out["header"]["header"]) && str(out["header"]["header"]["name"]) !== null ? out : null;
}

/** The register's record (`PageHeader`), read strictly. */
export type StationHeader = { readonly name: string; readonly slug: string | null; readonly eva: string | null; readonly stationNo: string | null; readonly street: string | null; readonly zipcode: string | null; readonly city: string | null; readonly land: string | null; readonly category: number | null };

export function headerOf(s: StationSections): StationHeader {
  const h = (s["header"]?.["header"] ?? {}) as Record<string, unknown>;
  const eva = str(h["eva"]);
  return {
    name: str(h["name"]) ?? "",
    slug: str(h["slug"]),
    eva: eva !== null && /^\d{7}$/u.test(eva) ? eva : null,
    stationNo: str(h["stationNo"]),
    street: str(h["street"]),
    zipcode: str(h["zipcode"]),
    city: str(h["city"]),
    land: str(h["land"]),
    category: int(h["category"]),
  };
}

/** The station's point (`parking_charging.facilities.location`); null when the register gives none. */
export function pointOf(s: StationSections): { readonly lat: number; readonly lon: number } | null {
  const f = s["parking_charging"]?.["facilities"];
  const loc = isObj(f) ? f["location"] : null;
  return isObj(loc) && typeof loc["lat"] === "number" && typeof loc["lon"] === "number" ? { lat: loc["lat"], lon: loc["lon"] } : null;
}

/** The Land's key from its name in the answer's language (de or en), so the crumbs and the lead name it in the page's. */
function landOf(lang: Lang, name: string | null): { readonly land: string | null; readonly landKey: string | null } {
  if (name === null) return { land: null, landKey: null };
  const key = LAND_KEYS.find((k) => landNameOf("de", k) === name || landNameOf("en", k) === name) ?? null;
  return { land: key === null ? name : (landNameOf(lang, key) ?? name), landKey: key };
}

const STEPLESS = new Set(["yes", "partial", "no"]);

/** The facts the title, the description and the structured data say (`StationFacts`), from the register's record. */
export function factsOf(lang: Lang, s: StationSections): StationFacts {
  const h = headerOf(s);
  const p = pointOf(s);
  const step = str(s["step_free_now"]?.["stepFreeNow"] === undefined ? null : (s["step_free_now"]["stepFreeNow"] as Record<string, unknown>)["steplessAccess"]);
  const f = s["parking_charging"]?.["facilities"];
  return {
    street: h.street,
    zip: h.zipcode,
    city: h.city,
    lat: p?.lat ?? null,
    lon: p?.lon ?? null,
    stepless: step !== null && STEPLESS.has(step) ? (step as "yes" | "partial" | "no") : null,
    amenities: isObj(f) ? arr(f["flags"]).filter((x): x is string => typeof x === "string") : [],
    source: h.stationNo === null ? "delfi_zhv" : "db_stada",
    ...landOf(lang, h.land),
    place: null,
    stand: null,
  };
}

// ---------------------------------------------------------------- the cards

type StationCardId = "board" | "trains" | "lifts" | "platforms" | "alerts" | "around" | "connections";

function card(id: StationCardId, title: string, body: string, foot = "", attention = false): string {
  const f = foot === "" ? "" : `<footer class="pcard__foot" id="pcard-station-${id}-sources">${foot}</footer>`;
  return `<article class="pcard stpage__card stlive__card pcard--${attention ? "attention" : "ok"}" id="pcard-station-${id}" aria-labelledby="pcard-station-${id}-t"><header class="pcard__head"><h2 class="pcard__title" id="pcard-station-${id}-t">${esc(title)}</h2></header>${body}${f}</article>`;
}
const leadP = (text: string): string => `<p class="stpage__lead">${esc(text)}</p>`;

/** The stale line: the site's copy of the answer was kept past its life because the API did not answer again. */
function staleHtml(lang: Lang, r: BlockRead, now: Date): string {
  if (!r.stale) return "";
  const c = BLOCKS_COPY[lang].mw;
  const at = new Date(r.meta.asOf ?? r.meta.generatedAt);
  return `<p class="pcard__note fresh fresh--stale"><span class="fresh__w">${esc(c.panels.state.stale)}</span> · <time class="fresh__t" datetime="${esc(at.toISOString())}">${esc(fill(c.page.stand, { t: berlinWhen(lang, at, now) }))}</time></p>`;
}

/** The credit lines of the families a card shows a datum of; every family of the answer when it names none. */
function footOf(lang: Lang, r: BlockRead, families: readonly unknown[] = []): string {
  const shown = new Set(families.filter((x): x is string => typeof x === "string"));
  const list = r.meta.attribution.filter((a) => shown.size === 0 || shown.has(a.family));
  return sourcesFoot(lang, creditsOf(contextOf(lang, r), list));
}

/** The minutes the board's window spans; the API's default hour when it names none. */
function windowMinutes(data: Record<string, unknown>): number {
  const w = isObj(data["window"]) ? data["window"] : {};
  const from = Date.parse(str(w["from"]) ?? "");
  const until = Date.parse(str(w["until"]) ?? "");
  return Number.isNaN(from) || Number.isNaN(until) || until <= from ? 60 : Math.round((until - from) / 60_000);
}

type Side = BoardSide;
/** The board's view: the station's slug (its address) and the person's choices; absent, the bare board without a form. */
export type BoardView = { readonly slug: string; readonly filter: BoardFilter };

type LiveCopy = (typeof BLOCKS_COPY)[Lang]["station"]["live"];
/** A panel's words: the departures' or the arrivals'. */
function sideWordsOf(l: LiveCopy, side: Side): { readonly error: string; readonly none: string; readonly lead: string; readonly more: string; readonly col: string | null; readonly chipsId: string } {
  return side === "arr"
    ? { error: l.arrivalsError, none: l.arrivalsNone, lead: l.arrivalsLead, more: l.arrivalsMore, col: l.colFrom, chipsId: "station-arrivals" }
    : { error: l.boardError, none: l.boardNone, lead: l.boardLeadMixed, more: l.boardMore, col: null, chipsId: "station-board" };
}
/** How many rows the API's window matched; the rows given where it does not say. */
function matchedOf(data: Readonly<Record<string, unknown>>, given: number): number {
  const w = isObj(data["window"]) ? data["window"] : {};
  return int(w["matched"]) ?? given;
}
/** " · from 14:30" when the filter starts the board later than now; "" otherwise. */
function startsAtText(lang: Lang, f: BoardFilter, now: Date): string {
  const start = boardStartOf(f.time, now);
  return start === null ? "" : ` · ${fill(BLOCKS_COPY[lang].station.live.f.startsAt, { t: berlinWhen(lang, start, now) })}`;
}

/**
 * One side's panel body, the families its rows name (`null`: the read failed) and the answer's choices (the proposed
 * `BoardWindow.choices`; null when it holds none). Under a choice the panel counts what it keeps of the window
 * ("12 of 38") and says when nothing does; the mode chips over the rows are the form's once the answer has choices.
 */
function boardPanel(lang: Lang, side: Side, r: BlockRead | null, now: Date, f: BoardFilter = NO_FILTER): { readonly html: string; readonly families: readonly unknown[] | null; readonly choices: BoardChoices | null } {
  const l = BLOCKS_COPY[lang].station.live;
  const sw = sideWordsOf(l, side);
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["departures"])) return { html: leadP(sw.error), families: null, choices: null };
  const choices = boardChoicesOf(r.data);
  const mine: BoardFilter = side === f.side ? f : { ...f, side, to: null };
  const filtered = choices !== null && isFiltered({ ...mine, side: "dep" });
  const rows = r.data["departures"].filter(isObj);
  // an arrival's row names where its trip comes from (the proposed `Departure.origin`): the board's "from" column
  const deps = departuresOf(side === "arr" ? rows.map((x) => ({ ...x, destination: x["origin"] ?? null })) : rows);
  const families = rows.flatMap((x) => [x["sourceFamily"], x["realtimeSource"]]);
  const matched = matchedOf(r.data, deps.length);
  if (deps.length === 0) {
    const none = filtered && choices.total > 0 ? l.filteredNone : fill(sw.none, { m: windowMinutes(r.data) });
    return { html: leadP(none) + staleHtml(lang, r, now), families, choices };
  }
  const more = matched - deps.length;
  const html =
    leadP(fill(sw.lead, { t: berlinWhen(lang, atOf(r), now) }) + startsAtText(lang, f, now)) +
    (filtered ? `<p class="stlive__count" role="status">${esc(fill(l.filtered, { n: matched, total: choices.total }))}</p>` : "") +
    (choices === null ? modeChipsHtml(lang, sw.chipsId, deps) : "") +
    `<div class="stpage__scroll">${departuresTable(lang, deps, now, sw.col)}</div>` +
    (more > 0 ? `<p class="pcard__note">${esc(fill(sw.more, { n: more }))}</p>` : "") +
    staleHtml(lang, r, now);
  return { html, families, choices };
}

/**
 * The board (`listStationDepartures`), the main app's card since #1147: the departures and the arrivals (the proposed
 * `direction=arrivals`) as two tabs over one table shape, the tab list hidden until the page's script shows it, both
 * panels standing under their headings without one. Each panel judges its own read: a failed side says so, the other
 * stands. The credit lines are the families either side's rows name.
 */
export function boardCard(lang: Lang, r: BlockRead | null, now: Date, arrivals: BlockRead | null = null, view: BoardView | null = null): string {
  const l = BLOCKS_COPY[lang].station.live;
  const f = view?.filter ?? NO_FILTER;
  const dep = boardPanel(lang, "dep", r, now, f);
  const arrPanel = boardPanel(lang, "arr", arrivals, now, f);
  const id = "pcard-station-board";
  const word = (sd: Side): string => esc(sd === "arr" ? l.arrivalsTitle : l.boardTitle);
  const tab = (sd: Side): string =>
    `<button type="button" role="tab" class="chip stlive__tab" id="${id}-tab-${sd}" aria-controls="${id}-${sd}" aria-selected="${String(sd === f.side)}" tabindex="${sd === f.side ? "0" : "-1"}">${word(sd)}</button>`;
  const pane = (sd: Side, html: string): string => `<div class="stlive__panel" role="tabpanel" id="${id}-${sd}" aria-labelledby="${id}-tab-${sd}" tabindex="0"><h3 class="stlive__panelh">${word(sd)}</h3>${html}</div>`;
  // the form over the tabs, written from the chosen side's choices (the API filtered and counted them)
  const chosen = f.side === "arr" ? arrPanel.choices : dep.choices;
  const form = view === null || chosen === null ? "" : boardFilterForm(lang, view.slug, f, chosen, now);
  const body = form + `<div class="chips stlive__tabs" role="tablist" aria-label="${esc(l.side)}" hidden>${tab("dep")}${tab("arr")}</div>${pane("dep", dep.html)}${pane("arr", arrPanel.html)}`;
  const foot = [r === null || dep.families === null ? "" : footOf(lang, r, dep.families), arrivals === null || arrPanel.families === null ? "" : footOf(lang, arrivals, arrPanel.families)];
  return card("board", l.boardTitle, body, foot[0] === foot[1] ? foot[0] ?? "" : foot.join(""));
}

/** DB Timetables' board's rows as departures: its line and category name the mode; its delay is DB's own live figure. */
export function trainDeparturesOf(data: unknown): readonly Departure[] {
  if (!isObj(data)) return [];
  return arr(data["departures"]).flatMap((x) => {
    if (!isObj(x)) return [];
    const aimed = Date.parse(str(x["plannedAt"]) ?? "");
    if (Number.isNaN(aimed)) return [];
    const line = str(x["line"]);
    const delayMin = int(x["delayMin"]);
    return [{ aimed: new Date(aimed), delayMin, cancelled: x["cancelled"] === true, live: delayMin !== null, noForecast: false, line, destination: str(x["destination"]), platform: str(x["platform"]), travel: travelModeOf({ routeType: null, line, category: str(x["category"]) }) }];
  });
}

/** DB's train board (`getTrainBoard`), for a station with an EVA number: its own card and credit, its own Stand. */
export function trainsCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const l = BLOCKS_COPY[lang].station.live;
  const title = `${l.boardTitle} · ${l.colTrain}`;
  if (r === null || !isObj(r.data)) return card("trains", title, leadP(l.boardError));
  const deps = trainDeparturesOf(r.data);
  const fetched = Date.parse(str(r.data["fetchedAt"]) ?? "");
  const stand = Number.isNaN(fetched) ? "" : `<p class="stpage__stand">${esc(fill(l.boardDbStand, { t: berlinWhen(lang, new Date(fetched), now) }))}</p>`;
  if (deps.length === 0) return card("trains", title, leadP(fill(l.boardNone, { m: 60 })) + stand + staleHtml(lang, r, now), footOf(lang, r, ["db_timetables"]));
  return card("trains", title, stand + `<div class="stpage__scroll">${departuresTable(lang, deps, now)}</div>` + staleHtml(lang, r, now), footOf(lang, r, ["db_timetables"]));
}

const LIFT_SYM: Readonly<Record<string, string>> = { elevator: "🛗", escalator: "↗", travelator: "→" };

/** The lifts and escalators (`listStationFacilities`): out of service first (the API's order), each with its state. */
export function liftsCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const l = BLOCKS_COPY[lang].station.live;
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["facilities"])) return card("lifts", l.liftsTitle, leadP(l.liftsError));
  const counts = isObj(r.data["counts"]) ? r.data["counts"] : {};
  const out = int(counts["inactive"]) ?? 0;
  const total = out + (int(counts["active"]) ?? 0) + (int(counts["unknown"]) ?? 0);
  const rows = r.data["facilities"].filter(isObj);
  if (rows.length === 0) return card("lifts", l.liftsTitle, leadP(l.liftsNone) + staleHtml(lang, r, now), footOf(lang, r));
  const kinds = l.liftKind as Readonly<Record<string, string>>;
  const items = rows.map((x) => {
    const kind = str(x["kind"]) ?? "other";
    const state = str(x["state"]) ?? "unknown";
    const no = str(x["equipmentNo"]);
    const pos = str(x["position"]);
    const where = pos !== null && x["nameShared"] !== true ? pos : no !== null ? fill(l.liftNumber, { n: no }) : (pos ?? "");
    const word =
      state === "inactive"
        ? `<strong class="stlive__out"><span class="stpage__sym" aria-hidden="true">⛔</span>${esc(l.platformLift.out)}</strong>`
        : state === "active"
          ? `<span class="stlive__ok"><span class="stpage__sym" aria-hidden="true">✓</span>${esc(l.platformLift.ok)}</span>`
          : `<span><span class="stpage__sym" aria-hidden="true">?</span>${esc(l.liftUnknown)}</span>`;
    const why = str(x["stateExplanation"]);
    return `<li class="stlive__lift stlive__lift--${state === "inactive" || state === "active" ? state : "unknown"}"><span class="stpage__sym" aria-hidden="true">${LIFT_SYM[kind] ?? "▪"}</span><strong>${esc(kinds[kind] ?? kinds["other"] ?? kind)}</strong> ${where === "" ? "" : `${esc(where)}: `}${word}${why === null ? "" : ` · ${esc(fill(l.liftReason, { r: why }))}`}</li>`;
  });
  const body = leadP(fill(l.liftsLead, { n: total })) + `<ul class="stpage__list stlive__lifts">${items.join("")}</ul>` + staleHtml(lang, r, now);
  return card("lifts", l.liftsTitle, body, footOf(lang, r, rows.map((x) => x["sourceFamily"])), out > 0);
}

/** A page section's credit lines: the families it was read from. */
function sectionFoot(lang: Lang, page: BlockRead, s: Readonly<Record<string, unknown>> | undefined): string {
  const fams = arr(s?.["sources"]);
  return fams.length === 0 ? "" : footOf(lang, page, fams);
}

const FACTS = ["stepFree", "wheelchair", "tactileGuidance", "levelBoarding"] as const;
const FACT_HEAD: Readonly<Record<(typeof FACTS)[number], "stepFree" | "wheelchair" | "tactile" | "level">> = { stepFree: "stepFree", wheelchair: "wheelchair", tactileGuidance: "tactile", levelBoarding: "level" };

/** The platforms (`platforms` of the page: DB's station inventory): the station's own row, then each platform's. */
export function platformsCard(lang: Lang, page: BlockRead, s: StationSections): string {
  const p = BLOCKS_COPY[lang].station.platforms;
  const sec = s["platforms"];
  const stations = isObj(sec?.["platforms"]) ? arr(sec["platforms"]["stations"]).filter(isObj) : [];
  const list = stations.flatMap((st) => arr(st["list"]).filter(isObj));
  if (list.length === 0) return card("platforms", p.title, leadP(p.none));
  const words = p.word as Readonly<Record<string, string>>;
  const fact = (v: unknown): string => {
    const k = typeof v === "string" && v in words ? v : "unknown";
    return `<td class="stpage__fact stpage__fact--${k}">${esc(words[k] ?? "")}</td>`;
  };
  const head = `<tr><th scope="col">${esc(p.title)}</th><th scope="col">${esc(p.heightHead)}</th>${FACTS.map((f) => `<th scope="col">${esc(p.facts[FACT_HEAD[f]])}</th>`).join("")}</tr>`;
  const rows = list.map((x) => {
    const tracks = arr(x["tracks"]).filter((t): t is string => typeof t === "string");
    const name = str(x["name"]) ?? (tracks.length === 0 ? "" : fill(p.track, { t: tracks.join("/") }));
    const h = isObj(x["heightCm"]) ? x["heightCm"] : null;
    const height = h === null ? "" : int(h["min"]) === int(h["max"]) ? `${String(int(h["min"]))} cm` : `${String(int(h["min"]))}–${String(int(h["max"]))} cm`;
    const facts = isObj(x["facts"]) && x["stated"] !== false ? x["facts"] : {};
    return `<tr><th scope="row">${esc(name)}</th><td>${esc(height)}</td>${FACTS.map((f) => fact(facts[f])).join("")}</tr>`;
  });
  const body = leadP(fill(p.lead, { n: list.length })) + `<div class="stpage__scroll"><table class="stpage__table">${head}${rows.join("")}</table></div>`;
  return card("platforms", p.title, body, sectionFoot(lang, page, sec));
}

/** The disruptions (`service_alerts` of the page): each publisher's headline, the lines it names, at the station or not. */
export function alertsCard(lang: Lang, page: BlockRead, s: StationSections, now: Date): string {
  const c = BLOCKS_COPY[lang].station;
  const sec = s["service_alerts"];
  if (sec === undefined || !Array.isArray(sec["alerts"])) return card("alerts", c.live.alertsTitle, leadP(c.live.alertsError));
  const alerts = sec["alerts"].filter(isObj);
  const asOf = Date.parse(str(sec["asOf"]) ?? "");
  const t = berlinWhen(lang, Number.isNaN(asOf) ? atOf(page) : new Date(asOf), now);
  if (alerts.length === 0) return card("alerts", c.live.alertsTitle, leadP(fill(c.live.alertsNone, { t })), sectionFoot(lang, page, sec));
  const items = alerts.map((a) => {
    const lines = arr(a["lines"]).filter((x): x is string => typeof x === "string");
    const where = [...(a["atStation"] === true ? [c.live.alertsAtStation] : []), ...(lines.length === 0 ? [] : [fill(c.alertLines, { lines: lines.join(", ") })])];
    return `<li><strong>${esc(str(a["header"]) ?? "")}</strong>${where.length === 0 ? "" : ` <span class="stpage__note">· ${esc(where.join(" · "))}</span>`}</li>`;
  });
  return card("alerts", c.live.alertsTitle, `<ul class="stpage__list">${items.join("")}</ul>`, sectionFoot(lang, page, sec), true);
}

const FLAG_SYM: Readonly<Record<string, string>> = {
  has_public_facilities: "🚻", has_locker_system: "🧳", has_db_lounge: "🛋️", has_wifi: "📶", has_travel_center: "🎫", has_lost_and_found: "🔎", has_railway_mission: "🤝",
  has_travel_necessities: "🛒", has_parking: "🅿️", has_bicycle_parking: "🚲", has_taxi_rank: "🚕", has_car_rental: "🚗", has_local_public_transport: "🚌",
};

/** The facilities DB's register states (`parking_charging.facilities.flags`), with the stepless access word first; none for a stop it does not hold. */
export function facilitiesHtml(lang: Lang, page: BlockRead, s: StationSections): string {
  if (headerOf(s).stationNo === null) return "";
  const c = BLOCKS_COPY[lang].station.facilities;
  const facts = factsOf(lang, s);
  const flags = c.flags as Readonly<Record<string, string>>;
  const items = [
    ...(facts.stepless === null ? [] : [`<li><span class="stpage__sym" aria-hidden="true">♿</span>${esc(c.stepless[facts.stepless])}</li>`]),
    ...facts.amenities.filter((f) => f in flags).map((f) => `<li><span class="stpage__sym" aria-hidden="true">${FLAG_SYM[f] ?? "▪"}</span>${esc(flags[f] ?? f)}</li>`),
  ];
  const body = items.length === 0 ? `<p class="stpage__lead">${esc(c.none)}</p>` : `<ul class="stpage__flags">${items.join("")}</ul>`;
  const foot = sectionFoot(lang, page, s["header"]);
  return `<section class="pcard stpage__card" id="station-facilities" aria-labelledby="station-facilities-h"><h2 class="pcard__title" id="station-facilities-h">${esc(c.title)}</h2>${body}${foot === "" ? "" : `<footer class="pcard__foot">${foot}</footer>`}</section>`;
}

const LAMP: Readonly<Record<string, StatusLamp>> = { red: "red", yellow: "amber", green: "green" };

/** The first screen: the rail lamp's status line (its reasons in the main app's words, the lifts out of service), the jumps. */
export function firstHtml(lang: Lang, page: BlockRead, s: StationSections, lifts: BlockRead | null, now: Date): string {
  const c = BLOCKS_COPY[lang].station;
  const words = BLOCKS_COPY[lang].mw.ampel.lamp as Readonly<Record<string, string>>;
  const ra = s["rail_ampel"]?.["railAmpel"];
  const amp = isObj(ra) ? ra : { lamp: "unknown", reasons: [] };
  const lamp = LAMP[str(amp["lamp"]) ?? ""] ?? "unknown";
  const lampWord = lamp === "unknown" ? c.lampGrey : (words[str(amp["lamp"]) ?? ""] ?? c.lampGrey);
  const why = arr(amp["reasons"]).filter(isObj).flatMap((x): string[] => {
    const n = int(x["n"]) ?? 0;
    const of = int(x["of"]) ?? 0;
    switch (x["kind"]) {
      case "line": return [fill(c.rail.line, { line: str(x["line"]) ?? "", lamp: words[str(x["lamp"]) ?? ""] ?? "" })];
      case "cancelled": return [fill(c.rail.cancelled, { n, of })];
      case "late": return [fill(c.rail.late, { m: 5, n, of })];
      case "median": return [fill(c.rail.median, { m: int(x["min"]) ?? 0 })];
      case "platform": return [fill(c.rail.platform, { n })];
      case "alert": return [fill(c.rail.alert, { n })];
      case "sight": return [c.rail.sight];
      default: return [];
    }
  });
  const counts = lifts !== null && isObj(lifts.data) && isObj(lifts.data["counts"]) ? lifts.data["counts"] : null;
  const out = counts === null ? 0 : (int(counts["inactive"]) ?? 0);
  const parts = [...why, ...(out > 0 ? [fill(BLOCKS_COPY[lang].stationTop.lifts, { n: out })] : [])];
  const sentence = parts.length > 0 ? parts.join(" · ") : lamp === "green" ? c.rail.green : c.rail.few;
  const asOf = Date.parse(str(s["rail_ampel"]?.["asOf"]) ?? "");
  const stand = fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, Number.isNaN(asOf) ? atOf(page) : new Date(asOf), now) });
  const status = statusLine({ lamp: parts.length === 0 && lamp !== "green" ? "unknown" : lamp, lampWord: raw(esc(lampWord)), sentence: raw(esc(sentence)), stand: raw(esc(stand)), id: "station-status" });
  const total = counts === null ? null : out + (int(counts["active"]) ?? 0) + (int(counts["unknown"]) ?? 0);
  const jumps = jumpLinks(
    [
      { target: "pcard-station-board", label: raw(esc(c.live.boardTitle)), count: null },
      { target: "pcard-station-lifts", label: raw(esc(c.live.liftsTitle)), count: total },
      { target: "pcard-station-platforms", label: raw(esc(c.platforms.title)), count: null },
    ],
    raw(esc(c.page.jump)),
  );
  return `<div class="pagefirst" id="page-first">${String(status)}${String(jumps)}</div><!--/page-first-->`;
}

/** The register's kicker (Bahnhof · category), its address and its identifiers, as the main app's page head writes them. */
function headHtml(lang: Lang, h: StationHeader, facts: StationFacts): string {
  const c = BLOCKS_COPY[lang].station.page;
  const kicker = [c.kicker, ...(h.category === null ? [] : [fill(c.category, { c: h.category })])].join(" · ");
  const addr = [h.street, [h.zipcode, h.city].filter((x) => x !== null).join(" ")].filter((x) => x !== null && x !== "").join(", ");
  const where = [addr, ...(facts.land === null || facts.land === undefined ? [] : [facts.land])].filter((x) => x !== "");
  const codes = h.eva === null ? "" : `<p class="stpage__block"><span class="stpage__label">${esc(c.codes)}:</span> <span translate="no">EVA ${esc(h.eva)}</span></p>`;
  return (
    `<p class="stpage__kicker">${esc(kicker)}</p>` +
    (where.length === 0 ? "" : `<p class="stpage__block"><span class="stpage__label">${esc(c.address)}:</span> <span translate="no">${esc(where.join(" · "))}</span></p>`) +
    codes
  );
}

/** The reads one station page is written from; null where the API answered nothing usable (`trains`: also no EVA number). */
export type StationReads = {
  readonly page: BlockRead;
  readonly board: BlockRead | null;
  readonly lifts: BlockRead | null;
  readonly trains: BlockRead | null;
  /** The arrivals (the proposed `listStationDepartures.direction`); absent: an older caller, the panel says it failed. */
  readonly arrivals?: BlockRead | null;
  /** `listNearby` at the station's point, the place cards' own query: the places around it and the junctions near it. */
  readonly nearby?: BlockRead | null;
  /** `describeLocation` at the point: the town the station lies in. */
  readonly location?: BlockRead | null;
  /** `listStations` around the point: the stations near it, each with its page. */
  readonly stations?: BlockRead | null;
};

/** The station's fragment from its reads, in the main app's contract; null when the page's own answer does not hold. */
export function renderStationPage(lang: Lang, reads: StationReads, now: Date, filter: BoardFilter = NO_FILTER): StationRender | null {
  const s = sectionsOf(reads.page.data);
  return s === null ? null : renderStationSections(lang, s, reads, now, filter);
}

export type StationRender = { readonly html: string; readonly facts: StationFacts; readonly name: string };

/** The station's fragment from the page answer's sections, already read (`sectionsOf(reads.page.data)`). */
export function renderStationSections(lang: Lang, s: StationSections, reads: StationReads, now: Date, filter: BoardFilter = NO_FILTER): StationRender {
  const h = headerOf(s);
  const facts = factsOf(lang, s);
  const html =
    `<section class="station stpage" id="station">` +
    `<p class="stpage__name" translate="no">${esc(h.name)}</p>` +
    firstHtml(lang, reads.page, s, reads.lifts, now) +
    headHtml(lang, h, facts) +
    `<section class="station-live stlive" id="station-live">` +
    boardCard(lang, reads.board, now, reads.arrivals ?? null, h.slug === null ? null : { slug: h.slug, filter }) +
    (h.eva === null ? "" : trainsCard(lang, reads.trains, now)) +
    liftsCard(lang, reads.lifts, now) +
    platformsCard(lang, reads.page, s) +
    alertsCard(lang, reads.page, s, now) +
    `</section>` +
    facilitiesHtml(lang, reads.page, s) +
    aroundCard(lang, reads.nearby ?? null, now) +
    connectionsCard(lang, h, reads.location ?? null, reads.nearby ?? null, reads.stations ?? null) +
    `</section>`;
  return { html, facts, name: h.name };
}

/** The page's further reads, beside each other, once the page's own answer named the station (`at` its point, "lat,lon"). */
export async function readStationParts(cache: ApiCache, lang: Lang, slug: string, eva: string | null, o: { readonly timeoutMs?: number; readonly at?: string | null; readonly filter?: BoardFilter; readonly now?: Date } = {}): Promise<Omit<StationReads, "page">> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  const at = o.at ?? null;
  // the person's choices are the API's to keep and count (the proposed board filters); the bare board asks none
  const f = o.filter ?? NO_FILTER;
  const now = o.now ?? new Date();
  const boardQuery = (side: BoardSide) => ({ stationId: slug, limit: STATION_LIMITS.board, ...boardParams(f, side, now) });
  const [board, arrivals, lifts, trains, nearby, location, stations] = await Promise.all([
    readBlock(cache, lang, "/v1/stations/{stationId}/departures", boardQuery("dep"), t),
    readBlock(cache, lang, "/v1/stations/{stationId}/departures", boardQuery("arr"), t),
    readBlock(cache, lang, "/v1/stations/{stationId}/facilities", { stationId: slug, limit: STATION_LIMITS.lifts }, t),
    eva === null ? Promise.resolve(null) : readBlock(cache, lang, "/v1/train-boards/{eva}", { eva, limit: STATION_LIMITS.trains }, t),
    at === null ? Promise.resolve(null) : readBlock(cache, lang, "/v1/nearby", nearbyQuery(at), t),
    at === null ? Promise.resolve(null) : readBlock(cache, lang, LOCATION_PATH, { at }, t),
    at === null ? Promise.resolve(null) : readBlock(cache, lang, "/v1/stations", { at, radius_m: STATION_NEAR_M, limit: STATION_NEIGHBOURS + 1, railway: true }, t),
  ]);
  return { board, arrivals, lifts, trains, nearby, location, stations };
}
