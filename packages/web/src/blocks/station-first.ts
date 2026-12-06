/**
 * What stands first on a station page from the API, and the lines over its live cards, in today's markup: the first
 * block (the rail lamp's status line with its reasons linked to their cards, the next three departures, the line lamps,
 * the sources of what the block states, the jumps), then at the head of the live part the chips, the modes served
 * ("Hier fahren") and the lines here ("Linien hier"); and the stops-nearby card's static map. Pure: every figure is the
 * caller's, read from the released answers (`getStationPage`, `listStationDepartures`, `listStationFacilities`,
 * `getTrainBoard`'s interchange, `listStations`, `listStopBoards`); a part not read says nothing or its error, never none.
 */
import { alwaysShownText, esc, jumpLinks, liftCredits, PAGE_HEAD_COPY, pageLinesHtml, pageSourcesHtml, raw, sourcesOfHtml, statusLamp, statusLine, textOf, topItems, type JumpLink, type PageSource, type StatusLamp, type TopItem } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { clock, departureWhenHtml, lineBadge, type Departure } from "./departures.js";
import { distanceText } from "./place-fuel.js";
import { boardHref, NO_FILTER, type BoardFilter } from "./station-board-filter.js";

type Row = Readonly<Record<string, unknown>>;
const isObj = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);

/** How many departures stand in the first block (today's `STATION_FIRST_DEPARTURES`). */
export const STATION_FIRST_DEPARTURES = 3;
const RAIL_LAMP: Readonly<Record<string, StatusLamp>> = { red: "red", yellow: "amber", green: "green" };
/** A rail lamp as the page head's lamp: yellow is the pattern's amber, anything not judged its unknown. */
export const railLamp = (l: unknown): StatusLamp => RAIL_LAMP[str(l) ?? ""] ?? "unknown";
const lampWord = (lang: Lang, l: StatusLamp): string => PAGE_HEAD_COPY[lang].lamp[l];
const anchor = (id: string): string => `pcard-station-${id}`;
const boardAnchor = `#${anchor("board")}`;
/** A card's credits anchor when it has a footer of its own, else the card. */
const sourcesAnchor = (id: string, html: string): string => (html.includes(` id="${anchor(id)}-sources"`) ? `${anchor(id)}-sources` : anchor(id));
/** A credit line that stays in view beside the data it speaks for (today's `mustShow`). */
function mustShow(block: string): boolean {
  const open = block.slice(0, block.indexOf(">") + 1);
  return open.includes(`class="credit credit--`) || block.includes("credit__note") || alwaysShownText(textOf(block));
}

/** The board's address with one choice made, or the board's own anchor on a page without a slug. */
function hrefWith(lang: Lang, slug: string | null, f: Partial<BoardFilter>): string {
  return slug === null ? boardAnchor : boardHref(lang, slug, { ...NO_FILTER, ...f });
}
const lineChoice = (line: string, long: boolean): Partial<BoardFilter> => (long ? { mode: "long" } : { line });
const lineLabel = (lang: Lang, l: Row): string => (l["long"] === true ? BLOCKS_COPY[lang].station.rail.long : (str(l["line"]) ?? ""));

/** One reason of the rail lamp in words (today's `railReasonText`), with the board it was counted from when only one. */
export function reasonText(lang: Lang, r: Row): string {
  const c = BLOCKS_COPY[lang].station.rail;
  const sides: Readonly<Record<string, string>> = { dep: ` (${c.dep})`, arr: ` (${c.arr})` };
  const side = sides[str(r["side"]) ?? ""] ?? "";
  const n = int(r["n"]) ?? 0;
  const of = int(r["of"]) ?? 0;
  switch (r["kind"]) {
    case "line": return fill(c.line, { line: lineLabel(lang, r), lamp: lampWord(lang, railLamp(r["lamp"])) });
    case "cancelled": return fill(c.cancelled, { n, of }) + side;
    case "late": return fill(c.late, { m: 5, n, of }) + side;
    case "median": return fill(c.median, { m: int(r["min"]) ?? 0 });
    case "platform": return fill(c.platform, { n });
    case "alert": return fill(c.alert, { n });
    case "sight": return c.sight;
    default: return "";
  }
}

/** Where a reason links (today's `reasonHref`): a message the alerts, a line its filtered board, an arrivals count the arrivals side, else the board. */
export function reasonHref(lang: Lang, slug: string | null, r: Row): string {
  switch (r["kind"]) {
    case "alert": return `#${anchor("alerts")}`;
    case "line": return hrefWith(lang, slug, lineChoice(str(r["line"]) ?? "", r["long"] === true));
    case "cancelled":
    case "late": return r["side"] === "arr" ? hrefWith(lang, slug, { side: "arr" }) : boardAnchor;
    default: return boardAnchor;
  }
}

export type StationFirstInput = {
  readonly slug: string | null;
  /** The page answer's `railAmpel` (lamp, reasons, lines). */
  readonly ampel: unknown;
  /** The Stand, already in words. */
  readonly stand: string;
  /** The lifts read: out of service and all; null when it failed. */
  readonly lifts: { readonly out: number; readonly units: number } | null;
  /** The alerts the page answer lists; null when it states no list. */
  readonly alerts: number | null;
  /** The board's departures; null when it could not be read. */
  readonly departures: readonly Departure[] | null;
  readonly hasPlatforms: boolean;
  /** The cards as the page shows them, whose credits name the block's sources. */
  readonly cards: { readonly board: string; readonly lifts: string; readonly alerts: string };
};

/** The status line (today's `railStatusHtml`): the lamp, its reasons each linked to its card, the lifts out of service, the Stand. */
function statusHtml(lang: Lang, x: StationFirstInput, a: Row): string {
  const c = BLOCKS_COPY[lang].station.rail;
  const lamp = railLamp(a["lamp"]);
  const reasons = arr(a["reasons"]).filter(isObj).filter((r) => reasonText(lang, r) !== "");
  const parts = reasons.map((r) => `<a class="railampel__why" href="${esc(reasonHref(lang, x.slug, r))}">${esc(reasonText(lang, r))}</a>`);
  if (parts.length === 0) parts.push(esc(lamp === "green" ? c.green : c.few));
  const out = x.lifts?.out ?? 0;
  if (out > 0) parts.push(`<a class="railampel__why" href="#${anchor("lifts")}">${esc(fill(BLOCKS_COPY[lang].stationTop.lifts, { n: out }))}</a>`);
  return String(statusLine({ lamp, lampWord: raw(esc(lampWord(lang, lamp))), sentence: raw(parts.join(" · ")), stand: raw(esc(x.stand)), id: "station-status" }));
}

/** The next departures in the board's order (today's `departures`). */
function departureItems(lang: Lang, deps: readonly Departure[], now: Date): readonly TopItem[] {
  return deps.map((d) => ({
    severity: "info",
    what: raw(esc(d.line === null || d.line.trim() === "" ? "–" : d.line.trim())),
    where: raw(`<span translate="no">${esc(d.destination ?? "–")}</span>`),
    when: raw(departureWhenHtml(lang, d, now)),
  }));
}

/** The line lamps the rule could judge, each linking its filtered board (today's `railLinesHtml`); "" when none is judged. */
export function railLinesHtml(lang: Lang, slug: string | null, ampel: unknown): string {
  const judged = (isObj(ampel) ? arr(ampel["lines"]) : []).filter(isObj).filter((l) => railLamp(l["lamp"]) !== "unknown");
  if (judged.length === 0) return "";
  const item = (l: Row): string => {
    const lamp = railLamp(l["lamp"]);
    const word = esc(lampWord(lang, lamp));
    const label = esc(lineLabel(lang, l));
    const href = esc(hrefWith(lang, slug, lineChoice(str(l["line"]) ?? "", l["long"] === true)));
    return `<li class="railampel__line statusline--${lamp}"><a href="${href}" title="${label}: ${word}">${String(statusLamp(raw(word)))}<span translate="no">${label}</span></a></li>`;
  };
  return `<ul class="railampel" aria-label="${esc(BLOCKS_COPY[lang].station.rail.lines)}">${judged.map(item).join("")}</ul>`;
}

type Stated = "board" | "lifts" | "alerts";
/** The cards whose data the block states (today's `stationSources`): the departures the board's, a lift count the lifts', an alert count the alerts'. */
function statedCards(x: StationFirstInput, departures: number, lamp: StatusLamp): readonly Stated[] {
  const out = x.lifts?.out ?? 0;
  const alerts = x.alerts ?? 0;
  const nothing = out + alerts === 0 && x.lifts !== null && x.alerts !== null && lamp === "green";
  const stated: Stated[] = [];
  if (departures > 0) stated.push("board");
  if (out > 0 || (x.lifts?.units ?? 0) > 0 || nothing) stated.push("lifts");
  if (alerts > 0 || nothing) stated.push("alerts");
  return stated;
}

/** The register lines a stated card keeps in view, as text, in the card's order. */
function keptLines(html: string): readonly string[] {
  const lines: string[] = [];
  liftCredits(html, (b) => {
    if (mustShow(b)) lines.push(textOf(b));
    return false;
  });
  return lines;
}

/**
 * The first block (today's `stationFirstHtml`): the status line, the next departures, the line lamps, the register
 * lines a stated card keeps in view, the sources of what it states, then the jumps to the cards that hold something.
 */
export function stationFirstHtml(lang: Lang, x: StationFirstInput, now: Date): string {
  const c = BLOCKS_COPY[lang].station;
  const a = isObj(x.ampel) ? x.ampel : { lamp: "unknown", reasons: [], lines: [] };
  const deps = (x.departures ?? []).slice(0, STATION_FIRST_DEPARTURES);
  const stated = statedCards(x, deps.length, railLamp(a["lamp"]));
  const names: PageSource[] = stated.flatMap((id) => [...sourcesOfHtml(x.cards[id], `#${sourcesAnchor(id, x.cards[id])}`)]);
  const kept = stated.flatMap((id) => keptLines(x.cards[id]));
  const block = statusHtml(lang, x, a) + String(topItems(departureItems(lang, deps, now), raw(esc(c.live.boardTitle)))) + railLinesHtml(lang, x.slug, a) + pageLinesHtml(kept);
  const links: readonly JumpLink[] = [
    { target: anchor("board"), label: raw(esc(c.live.boardTitle)), count: deps.length === 0 ? 0 : null },
    { target: anchor("lifts"), label: raw(esc(c.live.liftsTitle)), count: x.lifts?.units ?? 0 },
    { target: anchor("platforms"), label: raw(esc(c.platforms.title)), count: x.hasPlatforms ? null : 0 },
    { target: anchor("alerts"), label: raw(esc(c.live.alertsTitle)), count: x.alerts ?? 0 },
  ];
  const guarded = kept.length > 0 ? `<div class="pagefirst__now" data-nosnippet>${block}</div>` : block;
  return `<div class="pagefirst" id="page-first">` + guarded + pageSourcesHtml(lang, names) + String(jumpLinks(links, raw(esc(c.page.jump)))) + `</div><!--/page-first-->`;
}

const sym = (s: string): string => `<span class="stpage__sym" aria-hidden="true">${s}</span>`;
export type StationChips = { readonly alerts: number | null; readonly cancelled: number | null; readonly liftsOut: number | null; readonly stepFree: { readonly now: number; readonly of: number } | null; readonly liveAt: Date | null };

/** The chips over the live cards (today's `chipsHtml`): the alerts, the cancelled, the lifts, step-free now; the board's Stand. */
export function chipsHtml(lang: Lang, x: StationChips): string {
  const k = BLOCKS_COPY[lang].station.live;
  const chip = (id: string, warn: boolean, symbol: string, text: string): string => {
    const cls = warn ? "stlive__chip stlive__chip--warn" : "stlive__chip";
    return `<li class="${cls}"><a href="#${anchor(id)}">${sym(symbol)}${esc(text)}</a></li>`;
  };
  const items: string[] = [];
  if (x.alerts !== null) items.push(x.alerts > 0 ? chip("alerts", true, "⚠️", fill(k.chipAlerts, { n: x.alerts })) : chip("alerts", false, "✓", k.chipNoAlerts));
  if (x.cancelled !== null && x.cancelled > 0) items.push(chip("board", true, "✕", fill(k.chipCancelled, { n: x.cancelled })));
  if (x.liftsOut !== null) items.push(x.liftsOut > 0 ? chip("lifts", true, "⛔", fill(k.chipLiftsOut, { n: x.liftsOut })) : chip("lifts", false, "✓", k.chipLiftsOk));
  if (x.stepFree !== null) items.push(chip("platforms", x.stepFree.now < x.stepFree.of, "♿", fill(k.chipStepFree, { n: x.stepFree.now, total: x.stepFree.of })));
  if (items.length === 0) return "";
  const at = x.liveAt === null ? "" : `<p class="stpage__stand">${esc(fill(k.chipLive, { t: clock(lang, x.liveAt) }))}</p>`;
  return `<nav class="stlive__chips" aria-label="${esc(k.now)}"><ul>${items.join("")}</ul>${at}</nav>`;
}

/** The modes a station is served by, in today's order. */
export const SERVED_MODES = ["rail", "sbahn", "subway", "tram", "bus"] as const;
export type ServedMode = (typeof SERVED_MODES)[number];
const SERVED_BADGE = { rail: "long", sbahn: "sbahn", subway: "subway", tram: "tram", bus: "bus" } as const;
const isUName = (l: string): boolean => /^U\s?\d/u.test(l.trim());
export type LineGroup = { readonly modes: readonly string[]; readonly lines: readonly string[] };
const strings = (v: unknown): readonly string[] => arr(v).flatMap((x) => (typeof x === "string" ? [x] : []));

/** The interchange's groups (`getTrainBoard` `interchange.lines`); null when the answer holds none. */
export function lineGroupsOf(data: unknown): readonly LineGroup[] | null {
  const ic = isObj(data) ? data["interchange"] : null;
  if (!isObj(ic)) return null;
  return arr(ic["lines"])
    .filter(isObj)
    .map((g) => ({ modes: strings(g["modes"]), lines: strings(g["lines"]) }))
    .filter((g) => g.lines.length > 0);
}

/** The modes of the interchange's groups: a tram line named U… an U-Bahn (today's `stationServedOf`). */
function groupModes(groups: readonly LineGroup[]): readonly string[] {
  const has: string[] = [];
  for (const g of groups) {
    const tram = g.modes.includes("tram");
    if (g.modes.includes("subway") || (tram && g.lines.some(isUName))) has.push("subway");
    if (tram && g.lines.some((l) => !isUName(l))) has.push("tram");
    if (g.modes.includes("bus")) has.push("bus");
  }
  return has;
}

/**
 * The modes served (today's `stationServedOf` and `servedShownOf`): the modes the station's own records name
 * (`listStations`), and the U-Bahn, tram and bus of its interchange; a DB station (an EVA number) always runs trains.
 * Null when neither was read.
 */
export function servedOf(recordModes: readonly string[] | null, groups: readonly LineGroup[] | null, register: boolean): readonly ServedMode[] | null {
  if (recordModes === null && groups === null) return null;
  const has = new Set<string>([...(recordModes ?? []), ...groupModes(groups ?? [])]);
  const served = SERVED_MODES.filter((m) => has.has(m));
  if (!register || served.includes("rail") || served.includes("sbahn")) return served;
  return ["rail", ...served];
}

/** "Hier fahren" with a badge per mode, in the page's words; "" when none is known. */
export function servedHtml(lang: Lang, served: readonly ServedMode[] | null): string {
  if (served === null || served.length === 0) return "";
  const words = BLOCKS_COPY[lang].place.stations.mode as Readonly<Record<ServedMode, string>>;
  const badges = served.map((m) => lineBadge(words[m], SERVED_BADGE[m])).join(" ");
  return `<p class="stlive__served"><strong>${esc(BLOCKS_COPY[lang].station.live.servedBy)}</strong> ${badges}</p>`;
}

/**
 * "Linien hier" (today's `linesHtml`): the interchange's U-Bahn, tram and bus lines under their mode words, each line
 * linking the board filtered to it. The read failed: the place card's error sentence; nothing to name: nothing.
 */
export function linesHereHtml(lang: Lang, slug: string | null, groups: readonly LineGroup[] | null | "error"): string {
  const k = BLOCKS_COPY[lang].station.live;
  const head = `<strong>${esc(k.linesHere)}</strong>`;
  if (groups === "error") return `<p class="stlive__lines stlive__lines--error">${head} ${esc(BLOCKS_COPY[lang].place.error)}</p>`;
  if (groups === null || groups.length === 0) return "";
  const words = BLOCKS_COPY[lang].place.stations.mode as Readonly<Record<string, string>>;
  const line = (l: string): string => {
    if (slug === null) return `<span translate="no">${esc(l)}</span>`;
    return `<a href="${esc(hrefWith(lang, slug, { line: l }))}" rel="nofollow" translate="no">${esc(l)}</a>`;
  };
  const group = (g: LineGroup): string => {
    const modes = esc(g.modes.map((m) => words[m] ?? m).join(" / "));
    return `<span class="stlive__mode">${modes}:</span> ${g.lines.map(line).join(", ")}`;
  };
  return `<p class="stlive__lines">${head} ${groups.map(group).join(" · ")}</p>`;
}

/** The nearby map's frame: a square of `MAP_SIZE` units, the walking radius drawn at `MAP_RING` units from its centre. */
export const MAP_SIZE = 240;
export const MAP_RING = 100;
type Point = { readonly lat: number; readonly lon: number };

/** A point on the map (today's `mapPoint`): metres east and north of the station scaled to the ring, held inside the frame. */
export function mapPoint(at: Point, p: Point, radiusM: number): { readonly x: number; readonly y: number } {
  const east = (p.lon - at.lon) * Math.cos((at.lat * Math.PI) / 180) * 111_320;
  const north = (p.lat - at.lat) * 110_540;
  const k = MAP_RING / radiusM;
  let x = east * k;
  let y = -north * k;
  const lim = MAP_SIZE / 2 - 12;
  const far = Math.max(Math.abs(x), Math.abs(y));
  if (far > lim) {
    x = (x * lim) / far;
    y = (y * lim) / far;
  }
  return { x: Math.round((MAP_SIZE / 2 + x) * 10) / 10, y: Math.round((MAP_SIZE / 2 + y) * 10) / 10 };
}

export type MapStop = { readonly letter: string; readonly name: string; readonly href: string | null; readonly point: Point | null };
type PlacedStop = MapStop & { readonly href: string; readonly point: Point };
const placed = (s: MapStop): s is PlacedStop => s.point !== null && s.href !== null;

/** One stop's mark: a lettered circle linking its view. */
function mapMark(at: Point, s: PlacedStop, radiusM: number): string {
  const p = mapPoint(at, s.point, radiusM);
  const x = String(p.x);
  const y = String(p.y);
  return (
    `<a href="${esc(s.href)}" class="stmap__stop" data-letter="${esc(s.letter)}">` +
    `<title>${esc(s.letter)} · <tspan translate="no">${esc(s.name)}</tspan></title>` +
    `<circle cx="${x}" cy="${y}" r="10"/>` +
    `<text x="${x}" y="${y}" dy="0.35em" text-anchor="middle">${esc(s.letter)}</text></a>`
  );
}

/** The static map (today's `nearbyMapSvg`): the radius as a ring, the station at its centre, each stop a lettered circle linking its view. */
export function nearbyMapSvg(lang: Lang, at: Point, stops: readonly MapStop[], radiusM: number): string {
  const c = String(MAP_SIZE / 2);
  const size = String(MAP_SIZE);
  const marks = stops
    .filter(placed)
    .map((s) => mapMark(at, s, radiusM))
    .join("");
  const role = marks === "" ? "img" : "group";
  return (
    `<svg class="stmap" viewBox="0 0 ${size} ${size}" role="${role}" aria-label="${esc(BLOCKS_COPY[lang].station.nearby.map)}" width="${size}" height="${size}">` +
    `<circle class="stmap__ring" cx="${c}" cy="${c}" r="${String(MAP_RING)}"/>` +
    `<text class="stmap__scale" x="${c}" y="${String(MAP_SIZE / 2 - MAP_RING - 4)}" text-anchor="middle">${esc(distanceText(lang, radiusM))}</text>` +
    `<rect class="stmap__station" x="${String(MAP_SIZE / 2 - 7)}" y="${String(MAP_SIZE / 2 - 7)}" width="14" height="14" rx="3"/>` +
    marks +
    `</svg>`
  );
}
