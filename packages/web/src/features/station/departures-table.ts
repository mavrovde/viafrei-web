/**
 * The departure board, one table for a place card's stops and a station's board: five columns a traveller scans down —
 * when (the countdown, the clock beneath it; a moved time inserted before the planned one struck through; a cancelled
 * one's planned clock struck through), the line as a badge, where it goes, the platform, and the state as a symbol AND a
 * word, never a colour alone.
 */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { TAGS } from "../../lib/dates.js";
import { dateTimeFormat } from "../../lib/intl-formats.js";
import { isSpace, runStart } from "../../lib/text-scan.js";
import type { Lang } from "../../site/pages.js";
import { type Departure, lineOf } from "./departures.js";
import { lineBadge, signedLine } from "./line-badge.js";
import { TRAVEL_MODES, type TravelMode } from "./travel-mode.js";

/** The Berlin clock time ("19:46"). */
export const clock = (lang: Lang, d: Date): string => dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
const timeTag = (lang: Lang, at: Date): string => `<time datetime="${at.toISOString()}">${esc(clock(lang, at))}</time>`;

/** The state of a departure: a class, a symbol and a word — every state has both. */
type DepartureState = { readonly kind: "cancelled" | "timetable" | "noforecast" | "ontime" | "late" | "early"; readonly strong: boolean; readonly symbol: string; readonly word: string; readonly spoken: string };

function departureState(lang: Lang, d: Pick<Departure, "cancelled" | "live" | "noForecast" | "delayMin">): DepartureState {
  const s = BLOCKS_COPY[lang].place.stations;
  if (d.cancelled) return { kind: "cancelled", strong: true, symbol: "✕", word: s.cancelled, spoken: s.cancelled };
  // a departure no live feed spoke for is the timetable's time, and says so — never "on time"
  if (!d.live) return { kind: "timetable", strong: false, symbol: "○", word: s.timetable, spoken: s.timetable };
  if (d.noForecast) return { kind: "noforecast", strong: false, symbol: "?", word: s.board.noForecast, spoken: s.noForecast };
  if (d.delayMin === null || d.delayMin === 0) return { kind: "ontime", strong: false, symbol: "✓", word: s.onTime, spoken: s.onTime };
  if (d.delayMin > 0) return { kind: "late", strong: d.delayMin >= 5, symbol: "▲", word: `+${String(d.delayMin)}`, spoken: fill(s.late, { m: d.delayMin }) };
  return { kind: "early", strong: false, symbol: "▼", word: `−${String(-d.delayMin)}`, spoken: fill(s.early, { m: -d.delayMin }) };
}

/** The time cell: the countdown over the clock; a moved time before the planned one struck through; a cancelled one's planned clock struck through. */
export function departureWhenHtml(lang: Lang, d: Pick<Departure, "aimed" | "delayMin" | "cancelled">, now: Date): string {
  const s = BLOCKS_COPY[lang].place.stations;
  const leaves = new Date(d.aimed.getTime() + (d.cancelled ? 0 : (d.delayMin ?? 0)) * 60_000);
  const mins = Math.max(0, Math.round((leaves.getTime() - now.getTime()) / 60_000));
  const countdown = `<strong class="pcard__in">${esc(mins === 0 ? s.now : fill(s.board.inMin, { m: mins }))}</strong>`;
  if (d.cancelled) return `${countdown}<del class="pcard__clock num">${timeTag(lang, d.aimed)}</del>`;
  const moved = d.delayMin !== null && d.delayMin !== 0;
  const clockHtml = moved ? `<ins>${timeTag(lang, leaves)}</ins> <del>${timeTag(lang, d.aimed)}</del>` : timeTag(lang, leaves);
  return `${countdown}<span class="pcard__clock num">${clockHtml}</span>`;
}

const HAUPTBAHNHOF = "Hauptbahnhof";
const LETTER_LAST = /\p{L}$/u;
const LETTER_FIRST = /^\p{L}/u;
/** Each "Hauptbahnhof" standing as a word written "Hbf", with the white space and one comma before it; read once. */
function hauptbahnhofShort(name: string): string {
  let out = "";
  let from = 0;
  for (let at = name.indexOf(HAUPTBAHNHOF); at >= 0; at = name.indexOf(HAUPTBAHNHOF, at + 1)) {
    const end = at + HAUPTBAHNHOF.length;
    if (LETTER_LAST.test(name.slice(Math.max(0, at - 2), at)) || LETTER_FIRST.test(name.slice(end, end + 2))) continue;
    let start = runStart(name, at, isSpace, from);
    if (start > from && name[start - 1] === ",") start = runStart(name, start - 1, isSpace, from);
    out += `${name.slice(from, start)}${start === 0 ? "Hbf" : " Hbf"}`;
    from = end;
  }
  return out + name.slice(from);
}

/** A destination as a board shows it: "Hauptbahnhof" written "Hbf", the comma before it gone with it. Display only. */
export function destinationShown(name: string): string {
  return hauptbahnhofShort(name)
    .replace(/\s{2,}/gu, " ")
    .trim();
}

/** A replacement stop named by a code ("Ersatz 621 1"), said to be one. */
const isReplacementStopCode = (name: string): boolean => /^\s*Ersatz(?:\s+\d+)+\s*$/u.test(name);
/** The rail modes, whose platform is a "Gleis"; a tram, U-Bahn, bus or replacement bus leaves from a "Steig". */
const TRACK_MODES: ReadonlySet<TravelMode> = new Set(["long", "regional", "sbahn"]);

/** The platform cell's words: "Gl. 7" for a train, "Steig 2" for a tram, U-Bahn or bus. */
function platformText(lang: Lang, mode: TravelMode, p: string): string {
  const b = BLOCKS_COPY[lang].place.stations.board;
  return fill(TRACK_MODES.has(mode) ? b.platform : b.stand, { p });
}

/** The rail-replacement badge: the bus pictogram and the word in the page's language. */
const sevBadge = (lang: Lang): string => `<span class="pcard__sev"><span aria-hidden="true">🚌</span> ${esc(BLOCKS_COPY[lang].place.stations.replacementBus)}</span>`;

/** The state cell: the symbol and the word, the spoken words for a screen reader where the shown one is short. */
function departureStateHtml(lang: Lang, d: Pick<Departure, "cancelled" | "live" | "noForecast" | "delayMin">): string {
  const st = departureState(lang, d);
  const word = st.word === st.spoken ? esc(st.word) : `<span aria-hidden="true">${esc(st.word)}</span><span class="visually-hidden">${esc(st.spoken)}</span>`;
  return `<span class="pcard__state pcard__state--${st.kind}${st.strong ? " pcard__state--strong" : ""}"><span aria-hidden="true">${st.symbol}</span> ${word}</span>`;
}

/**
 * How a board writes its rows beyond the place card's table: the table's class, its caption (the station display's
 * head line, #1083) and the place column's words (#1092 item 3: "Gleis 8 D-G", "Steig 11", "Bussteig 85
 * (Ersatzverkehr)"; null keeps the short "Gl. 7").
 */
type BoardTableOptions = {
  readonly tableClass?: string;
  readonly caption?: { readonly id: string; readonly html: string } | null;
  readonly place?: ((d: Departure) => string | null) | null;
  /** The rows past `shown` go in a second body (`tbody.pcard__rest#<id>`), the same columns, folded by the caller's toggle. */
  readonly fold?: { readonly shown: number; readonly id: string } | null;
  /** The line as the sign reads it (`signedLine`): the station page's board; the place card keeps the bare name. */
  readonly signed?: boolean;
};

/** One row of the board; `place` words the place column as the station display says it; `signed` the line as its sign reads (`signedLine`). */
export function departureRow(lang: Lang, d: Departure, now: Date, place: BoardTableOptions["place"] = null, signed = false): string {
  const s = BLOCKS_COPY[lang].place.stations;
  const name = lineOf(d);
  const line = name === null ? "–" : lineBadge(signed ? signedLine(lang, name, d.travel) : name, d.travel, d.colour ?? null);
  const pf = d.platform ?? "";
  const sev = d.travel === "sev" ? `<span class="pcard__sevline">${sevBadge(lang)}${pf === "" ? ` ${esc(s.replacementStop)}` : ""}</span>` : "";
  const dest = d.destination === null ? null : destinationShown(d.destination);
  const titled = (n: string): string => `<span translate="no" title="${esc(n)}">${esc(n)}</span>`;
  const destHtml =
    dest === null
      ? `<span class="pcard__dest">–</span>`
      : isReplacementStopCode(dest)
        ? `<span class="pcard__dest">${esc(fill(s.toReplacement, { d: "\u0000" })).replace("\u0000", () => titled(dest))}</span>`
        : `<span class="pcard__dest" translate="no" title="${esc(dest)}">${esc(dest)}</span>`;
  const said = pf === "" || place === null ? null : place(d);
  const platform = pf === "" ? "–" : said === null ? `<span translate="no">${esc(platformText(lang, d.travel, pf))}</span>` : `<span class="stlive__gleis" translate="no">${esc(said)}</span>`;
  return (
    `<tr class="pcard__dep${d.cancelled ? " pcard__dep--cancelled" : ""}" data-mode="${d.travel}"><td class="pcard__when">${departureWhenHtml(lang, d, now)}</td><td class="pcard__lc">${line}</td>` +
    `<td class="pcard__to">${sev}${destHtml}</td><td class="pcard__pf">${platform}</td><td class="pcard__st">${departureStateHtml(lang, d)}</td></tr>`
  );
}

/** The board: a table of five columns, its heads in the page's language; `fromWord` heads an arrivals board's origins. */
export function departuresTable(lang: Lang, deps: readonly Departure[], now: Date, fromWord: string | null = null, opts: BoardTableOptions = {}): string {
  const k = BLOCKS_COPY[lang].board;
  const head =
    `<thead><tr><th scope="col">${esc(k.colTime)}</th><th scope="col">${esc(k.colLine)}</th>` +
    `<th scope="col">${esc(fromWord ?? k.colTo)}</th><th scope="col">${esc(k.colPlatform)}</th><th scope="col">${esc(k.colNote)}</th></tr></thead>`;
  const cap = opts.caption ?? null;
  const caption = cap === null ? "" : `<caption class="stlive__cap" id="${cap.id}">${cap.html}</caption>`;
  const row = (d: Departure): string => departureRow(lang, d, now, opts.place ?? null, opts.signed === true);
  const fold = opts.fold ?? null;
  const shown = fold === null ? deps : deps.slice(0, fold.shown);
  const rest = fold === null ? [] : deps.slice(fold.shown);
  const restBody = fold === null || rest.length === 0 ? "" : `<tbody class="pcard__rest" id="${fold.id}">${rest.map(row).join("")}</tbody>`;
  return `<table class="${opts.tableClass ?? "pcard__board"}">${caption}${head}<tbody>${shown.map(row).join("")}</tbody>${restBody}</table>`;
}

/**
 * The mode chips over a board's rows: "alle" and one chip per travel mode the departures carry, in the board's order,
 * and nothing when fewer than two modes are there. Radios with no form and no script: `site.css` keys on `.tmchips`.
 */
export function modeChipsHtml(lang: Lang, id: string, deps: readonly Departure[]): string {
  const here = new Set(deps.map((d) => d.travel));
  const modes = TRAVEL_MODES.filter((m) => here.has(m));
  if (modes.length < 2) return "";
  const k = BLOCKS_COPY[lang].board;
  const chip = (value: string, word: string, checked: boolean): string => `<label class="chip"><input type="radio" name="tm-${id}" value="${value}"${checked ? " checked" : ""}> ${esc(word)}</label>`;
  return `<fieldset class="chips tmchips"><legend>${esc(k.filterMode)}</legend>${chip("", k.every, true)}${modes.map((m) => chip(m, k.modes[m], false)).join("")}</fieldset>`;
}
