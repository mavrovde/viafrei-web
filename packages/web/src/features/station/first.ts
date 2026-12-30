/**
 * What stands first on a station page: the rail lamp's status line with its reasons linked to their cards, the next three
 * departures, the line lamps, the sources of what the block states, the jumps. Every figure is the caller's; a part not
 * read says nothing or its error, never none.
 */
import { alwaysShownText, esc, type JumpLink, jumpLinks, liftCredits, PAGE_HEAD_COPY, pageLinesHtml, type PageSource, pageSourcesHtml, raw, sourcesOfHtml, type StatusLamp, statusLamp, statusLine, textOf, type TopItem, topItems } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { isQuiet, type Reports, reportsText } from "../../blocks/quiet.js";
import { arr, int, isObj, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { type BoardFilter, boardHref, NO_FILTER } from "./board-filter.js";
import type { Departure } from "./departures.js";
import { departureWhenHtml } from "./departures-table.js";

type Row = Readonly<Record<string, unknown>>;

/** How many departures stand in the first block (today's `STATION_FIRST_DEPARTURES`). */
export const STATION_FIRST_DEPARTURES = 3;
const RAIL_LAMP: Readonly<Record<string, StatusLamp>> = { red: "red", yellow: "amber", green: "green" };
/** A rail lamp as the page head's lamp: yellow is the pattern's amber, anything not judged its unknown. */
const railLamp = (l: unknown): StatusLamp => RAIL_LAMP[str(l) ?? ""] ?? "unknown";
const lampWord = (lang: Lang, l: StatusLamp): string => PAGE_HEAD_COPY[lang].lamp[l];
export const anchor = (id: string): string => `pcard-station-${id}`;
const boardAnchor = `#${anchor("board")}`;
/** A card's credits anchor when it has a footer of its own, else the card. */
const sourcesAnchor = (id: string, html: string): string => (html.includes(` id="${anchor(id)}-sources"`) ? `${anchor(id)}-sources` : anchor(id));
/** A credit line that stays in view beside the data it speaks for (today's `mustShow`). */
function mustShow(block: string): boolean {
  const open = block.slice(0, block.indexOf(">") + 1);
  return open.includes(`class="credit credit--`) || block.includes("credit__note") || alwaysShownText(textOf(block));
}

/** The board's address with one choice made, or the board's own anchor on a page without a slug. */
export function hrefWith(lang: Lang, slug: string | null, f: Partial<BoardFilter>): string {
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

type StationFirstInput = {
  readonly slug: string | null;
  /** The page answer's `railAmpel` (lamp, reasons, lines). */
  readonly ampel: unknown;
  /** The Stand, already in words. */
  readonly stand: string;
  /** The lifts read: out of service and all; null when it failed. */
  readonly lifts: { readonly out: number; readonly units: number } | null;
  /** The alerts the page answer lists; null when it states no list. */
  readonly alerts: number | null;
  /** The reports on the roads around that the page lists. */
  readonly roads: Reports;
  /** An answer of the page did not come, is old, or lacks a source. */
  readonly gap: boolean;
  /** The board's departures; null when it could not be read. */
  readonly departures: readonly Departure[] | null;
  readonly hasPlatforms: boolean;
  /** The cards as the page shows them, whose credits name the block's sources. */
  readonly cards: { readonly board: string; readonly lifts: string; readonly alerts: string };
  /** The lead (markup): what lastingly holds of the station (`lead.ts`). */
  readonly lead: string;
};

/** The status line (today's `railStatusHtml`): the lamp, its reasons each linked to its card, the lifts out of service, the Stand. */
function statusHtml(lang: Lang, x: StationFirstInput, a: Row): string {
  const c = BLOCKS_COPY[lang].station.rail;
  const lamp = railLamp(a["lamp"]);
  const reasons = arr(a["reasons"]).filter(isObj).filter((r) => reasonText(lang, r) !== "");
  const parts = reasons.map((r) => `<a class="railampel__why" href="${esc(reasonHref(lang, x.slug, r))}">${esc(reasonText(lang, r))}</a>`);
  const out = x.lifts?.out ?? 0;
  const link = (href: string, words: string): string => `<a class="railampel__why" href="${href}">${esc(words)}</a>`;
  if (parts.length === 0 && lamp !== "green") parts.push(esc(c.few));
  // a green lamp says "nothing reported" for the trains, the messages, the lifts and the roads the page lists (`blocks/quiet.ts`)
  const alerts = (x.alerts ?? 0) === 0 ? null : link(`#${anchor("alerts")}`, fill(c.alert, { n: x.alerts ?? 0 }));
  const roads = reportsText(lang, x.roads);
  const near = roads === null ? null : link(`#${anchor("nearby")}`, `${BLOCKS_COPY[lang].state.roads}: ${roads}`);
  if (parts.length === 0 && out === 0) parts.push(alerts ?? (isQuiet(lang, { gap: x.gap }) ? (near ?? esc(c.green)) : esc(BLOCKS_COPY[lang].gap.note)));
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
  return `<div class="pagefirst" id="page-first">` + guarded + x.lead + pageSourcesHtml(lang, names) + String(jumpLinks(links, raw(esc(c.page.jump)))) + `</div><!--/page-first-->`;
}
